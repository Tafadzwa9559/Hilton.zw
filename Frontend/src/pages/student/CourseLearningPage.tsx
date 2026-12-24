import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Film,
  ListVideo,
  Loader2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { LessonItem } from '../../components/common/LessonItem';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { MuxLessonPlayer } from '../../components/video/MuxLessonPlayer';
import { LessonAssessmentModal } from '../../components/assessment/LessonAssessmentModal';
import { FOREX_MEDIA } from '../../assets';
import {
  assessmentApi,
  courseApi,
  lessonApi,
  progressApi,
  telegramApi,
} from '../../services/api';
import { ApiClientError } from '../../lib/apiClient';
import type {
  ApiAssessmentResult,
  ApiAuthorizedPlayback,
  ApiCourse,
  ApiCourseCompletionResult,
  ApiCourseModule,
  ApiCourseProgressSummary,
  ApiLessonDetail,
  ApiLessonPlaybackResponse,
  ApiStartedAssessmentAttempt,
  ApiStartSessionResponse,
  ApiStudentAssessmentOverview,
  ApiStudentLesson,
  ApiTelegramAccess,
} from '../../types/api';
import {
  formatClockTime,
  formatDurationSeconds,
} from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const HEARTBEAT_INTERVAL_MS = 15_000;

export function CourseLearningPage() {
  useDocumentTitle('Course Player');

  const [course, setCourse] = useState<ApiCourse | null>(null);
  const [modules, setModules] = useState<ApiCourseModule[]>([]);
  const [lessons, setLessons] = useState<ApiStudentLesson[]>([]);
  const [courseProgress, setCourseProgress] =
    useState<ApiCourseProgressSummary | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  const [lessonDetail, setLessonDetail] = useState<ApiLessonDetail | null>(null);
  const [playback, setPlayback] = useState<ApiLessonPlaybackResponse | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const [session, setSession] = useState<ApiStartSessionResponse | null>(null);
  const [watchedSeconds, setWatchedSeconds] = useState<number>(0);
  const [lastPositionSeconds, setLastPositionSeconds] = useState<number>(0);
  const [lessonProgressPct, setLessonProgressPct] = useState<number>(0);
  const [requiredPct, setRequiredPct] = useState<number>(90);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [isLoadingCourse, setIsLoadingCourse] = useState<boolean>(true);
  const [isLoadingLesson, setIsLoadingLesson] = useState<boolean>(false);
  const [courseError, setCourseError] = useState<string | null>(null);
  const [actionAlert, setActionAlert] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isCompleting, setIsCompleting] = useState<boolean>(false);
  const [completionResult, setCompletionResult] =
    useState<ApiCourseCompletionResult | null>(null);
  const [telegramAccess, setTelegramAccess] = useState<ApiTelegramAccess | null>(
    null,
  );
  const [isRetryingTelegram, setIsRetryingTelegram] = useState<boolean>(false);
  const [mobileLessonsOpen, setMobileLessonsOpen] = useState<boolean>(false);

  // Compulsory 10-question lesson assessment state
  const [assessmentOverview, setAssessmentOverview] =
    useState<ApiStudentAssessmentOverview | null>(null);
  const [activeAttempt, setActiveAttempt] =
    useState<ApiStartedAssessmentAttempt | null>(null);
  const [reviewResult, setReviewResult] = useState<ApiAssessmentResult | null>(
    null,
  );
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [isStartingAssessment, setIsStartingAssessment] = useState(false);
  const [isLoadingReview, setIsLoadingReview] = useState(false);

  const sessionRef = useRef<ApiStartSessionResponse | null>(null);
  sessionRef.current = session;
  const currentTimeRef = useRef<number>(0);
  const playbackRateRef = useRef<number>(1.0);

  const loadCourseAndLessons = useCallback(
    async (preserveSelectedId?: string | null) => {
      setIsLoadingCourse(true);
      setCourseError(null);

      try {
        const courses = await courseApi.listCourses();
        const primary = courses[0] ?? null;
        if (!primary) {
          setCourse(null);
          setModules([]);
          setLessons([]);
          setCourseProgress(null);
          return;
        }

        setCourse(primary);

        const existingEnrollment = await courseApi.getEnrollment(primary.id);
        if (!existingEnrollment) {
          try {
            await courseApi.enroll(primary.id);
          } catch (enrollErr) {
            if (
              !(
                enrollErr instanceof ApiClientError &&
                enrollErr.code === 'NETWORK_ERROR'
              )
            ) {
              throw enrollErr;
            }
          }
        }

        const [lessonsRes, progressRes, tgRes, modulesRes] = await Promise.all([
          courseApi.getLessons(primary.id),
          courseApi.getProgress(primary.id),
          telegramApi.getStatus(primary.id),
          courseApi.getModules(primary.id).catch(() => []),
        ]);

        setLessons(lessonsRes);
        setCourseProgress(progressRes);
        setTelegramAccess(tgRes);
        setModules(modulesRes);

        const targetId =
          preserveSelectedId &&
          lessonsRes.some(
            (l) => l.id === preserveSelectedId && l.status !== 'locked',
          )
            ? preserveSelectedId
            : (lessonsRes.find((l) => l.status === 'unlocked')?.id ??
              lessonsRes.find((l) => l.status === 'completed')?.id ??
              null);

        setSelectedLessonId(targetId);
      } catch (err) {
        setCourseError(
          err instanceof Error
            ? err.message
            : 'Unable to load course lessons.',
        );
      } finally {
        setIsLoadingCourse(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadCourseAndLessons();
  }, [loadCourseAndLessons]);

  const loadSelectedLesson = useCallback(async (lessonId: string) => {
    setIsLoadingLesson(true);
    setPlayback(null);
    setPlaybackError(null);
    setSession(null);
    setIsPlaying(false);
    setActionAlert(null);
    setAssessmentOverview(null);

    try {
      const [detail, assessOverview] = await Promise.all([
        lessonApi.getLesson(lessonId),
        assessmentApi.getLessonOverview(lessonId).catch(() => null),
      ]);
      setLessonDetail(detail);
      setAssessmentOverview(assessOverview);
      setWatchedSeconds(detail.progress.watched_seconds);
      setLastPositionSeconds(detail.progress.last_position_seconds ?? 0);
      currentTimeRef.current = detail.progress.last_position_seconds ?? 0;
      setLessonProgressPct(detail.progress.progress_percentage);

      if (detail.has_video && detail.video_status === 'ready') {
        try {
          const playbackRes = await lessonApi.getPlayback(lessonId);
          setPlayback(playbackRes);
          if (playbackRes.last_position_seconds > 0) {
            setLastPositionSeconds(playbackRes.last_position_seconds);
            currentTimeRef.current = playbackRes.last_position_seconds;
          }
        } catch (err) {
          setPlaybackError(
            err instanceof Error
              ? err.message
              : 'Unable to load signed Mux playback token for this lesson.',
          );
        }
      }

      // Start server-validated playback session for watch-time & resume tracking.
      const started = await progressApi.startSession(lessonId);
      setSession(started);
      setWatchedSeconds(started.watched_seconds);
      setLastPositionSeconds(started.last_position_seconds ?? 0);
      currentTimeRef.current = started.last_position_seconds ?? 0;
      setLessonProgressPct(started.progress_percentage);
      setRequiredPct(started.required_completion_percentage);
    } catch (err) {
      setLessonDetail(null);
      setActionAlert({
        tone: 'error',
        text:
          err instanceof ApiClientError && err.code === 'LESSON_LOCKED'
            ? 'This lesson is locked. Complete all preceding lessons first.'
            : err instanceof Error
              ? err.message
              : 'Unable to load lesson.',
      });
    } finally {
      setIsLoadingLesson(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLessonId) {
      void loadSelectedLesson(selectedLessonId);
    }
  }, [selectedLessonId, loadSelectedLesson]);

  const sendHeartbeatNow = useCallback(async () => {
    const activeSession = sessionRef.current;
    if (!activeSession) return;

    try {
      const hb = await progressApi.sendHeartbeat({
        session_id: activeSession.session_id,
        session_token: activeSession.session_token,
        current_time_seconds: Math.min(
          activeSession.duration_seconds,
          Math.max(0, Math.floor(currentTimeRef.current)),
        ),
        playback_rate: playbackRateRef.current,
      });
      setWatchedSeconds(hb.watched_seconds);
      setLastPositionSeconds(hb.last_position_seconds);
      setLessonProgressPct(hb.progress_percentage);
      setRequiredPct(hb.required_completion_percentage);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INVALID_SESSION') {
        setIsPlaying(false);
        setActionAlert({
          tone: 'info',
          text: err.message,
        });
      }
    }
  }, []);

  // Periodic server-side heartbeat while the Mux player is actively playing.
  useEffect(() => {
    if (!isPlaying || !session || lessonDetail?.progress.completed) {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void sendHeartbeatNow();
    }, HEARTBEAT_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isPlaying, session, lessonDetail?.progress.completed, sendHeartbeatNow]);

  const handleRefreshPlaybackToken = useCallback(async (): Promise<ApiAuthorizedPlayback | null> => {
    if (!lessonDetail) return null;
    const refreshed = await lessonApi.getPlayback(lessonDetail.id);
    setPlayback(refreshed);
    return refreshed.playback;
  }, [lessonDetail]);

  const currentIndex = useMemo(
    () => lessons.findIndex((lesson) => lesson.id === selectedLessonId),
    [lessons, selectedLessonId],
  );
  const currentSummary = currentIndex >= 0 ? lessons[currentIndex] : null;
  const previousLesson = currentIndex > 0 ? lessons[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < lessons.length - 1
      ? lessons[currentIndex + 1]
      : null;
  const isNextUnlocked = Boolean(nextLesson && nextLesson.status !== 'locked');

  const moduleNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const mod of modules) {
      map.set(mod.id, mod.title);
    }
    return map;
  }, [modules]);

  const handleCompleteLesson = useCallback(async () => {
    const activeSession = sessionRef.current;
    if (!lessonDetail || !activeSession || !course) return;
    setIsCompleting(true);
    setActionAlert(null);

    try {
      await sendHeartbeatNow();

      const completed = await progressApi.completeLesson({
        lesson_id: lessonDetail.id,
        session_id: activeSession.session_id,
        session_token: activeSession.session_token,
      });

      setIsPlaying(false);
      setWatchedSeconds(completed.watched_seconds);
      setLessonProgressPct(completed.progress_percentage);

      if (completed.course_completion?.course_completed) {
        setCompletionResult(completed.course_completion);
        if (completed.course_completion.telegram_access) {
          setTelegramAccess(completed.course_completion.telegram_access);
        }
      }

      // Reload authoritative lessons, progress & assessment eligibility from backend.
      const [updatedLessons, updatedProgress, updatedAssessment] =
        await Promise.all([
          courseApi.getLessons(course.id),
          courseApi.getProgress(course.id),
          assessmentApi.getLessonOverview(lessonDetail.id).catch(() => null),
        ]);
      setLessons(updatedLessons);
      setCourseProgress(updatedProgress);
      if (updatedAssessment) {
        setAssessmentOverview(updatedAssessment);
      }
      setLessonDetail((prev) =>
        prev
          ? {
              ...prev,
              status: completed.completed ? 'completed' : prev.status,
              progress: {
                ...prev.progress,
                video_completed: true,
                assessment_passed: Boolean(completed.assessment_passed),
                completed: completed.completed,
                progress_percentage: completed.progress_percentage,
                watched_seconds: completed.watched_seconds,
                completed_at: completed.completed_at,
              },
            }
          : prev,
      );

      setActionAlert({
        tone: 'success',
        text: completed.course_completion?.course_completed
          ? completed.course_completion.certificate
            ? `Lesson and full Forex course completed! Certificate ${completed.course_completion.certificate.certificate_code} has been issued and your Telegram access is ready.`
            : 'Lesson and full Forex course completed! Your certificate and Telegram community access are ready.'
          : completed.completed
            ? 'Lesson completed! The next lesson is now unlocked.'
            : 'Video requirement verified! Click "Start Assessment" below and pass the 10-question quiz to unlock the next lesson.',
      });
    } catch (err) {
      setActionAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to complete lesson yet.',
      });
    } finally {
      setIsCompleting(false);
    }
  }, [course, lessonDetail, sendHeartbeatNow]);

  const handleStartAssessment = useCallback(async () => {
    if (!lessonDetail) return;
    setIsStartingAssessment(true);
    setActionAlert(null);
    try {
      const started = await assessmentApi.startAttempt(lessonDetail.id);
      setReviewResult(null);
      setActiveAttempt(started);
      setAssessmentModalOpen(true);
    } catch (err) {
      setActionAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to start the lesson assessment right now.',
      });
    } finally {
      setIsStartingAssessment(false);
    }
  }, [lessonDetail]);

  const handleViewLatestAssessmentResult = useCallback(async () => {
    const latestId = assessmentOverview?.latest_attempt?.id;
    if (!latestId) return;
    setIsLoadingReview(true);
    setActionAlert(null);
    try {
      const review = await assessmentApi.getAttemptReview(latestId);
      setActiveAttempt(null);
      setReviewResult(review);
      setAssessmentModalOpen(true);
    } catch (err) {
      setActionAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to load your assessment results.',
      });
    } finally {
      setIsLoadingReview(false);
    }
  }, [assessmentOverview]);

  const handleAssessmentSubmitted = useCallback(
    async (graded: ApiAssessmentResult) => {
      if (!course || !lessonDetail) return;

      if (graded.course_completion?.course_completed) {
        setCompletionResult(graded.course_completion);
        if (graded.course_completion.telegram_access) {
          setTelegramAccess(graded.course_completion.telegram_access);
        }
      }

      const [updatedLessons, updatedProgress, updatedOverview] =
        await Promise.all([
          courseApi.getLessons(course.id),
          courseApi.getProgress(course.id),
          assessmentApi.getLessonOverview(lessonDetail.id).catch(() => null),
        ]);

      setLessons(updatedLessons);
      setCourseProgress(updatedProgress);
      if (updatedOverview) setAssessmentOverview(updatedOverview);

      if (graded.passed) {
        setLessonDetail((prev) =>
          prev
            ? {
                ...prev,
                status: 'completed',
                progress: {
                  ...prev.progress,
                  video_completed: true,
                  assessment_passed: true,
                  completed: true,
                  completed_at: graded.submitted_at,
                },
              }
            : prev,
        );
        setActionAlert({
          tone: 'success',
          text: graded.course_completion?.course_completed
            ? graded.course_completion.certificate
              ? `Assessment passed (${Math.round(graded.score_percentage)}%) and course completed! Certificate ${graded.course_completion.certificate.certificate_code} is ready.`
              : `Assessment passed (${Math.round(graded.score_percentage)}%) and full Forex course completed!`
            : `Assessment passed (${Math.round(graded.score_percentage)}%)! The next lesson is now unlocked.`,
        });
      }
    },
    [course, lessonDetail],
  );

  const handleVideoEnded = useCallback(() => {
    void (async () => {
      await sendHeartbeatNow();
      if (lessonDetail && !lessonDetail.progress.completed) {
        await handleCompleteLesson();
      }
    })();
  }, [handleCompleteLesson, lessonDetail, sendHeartbeatNow]);

  const handleRetryTelegram = async () => {
    if (!course) return;
    setIsRetryingTelegram(true);
    try {
      const access = await telegramApi.provision(course.id);
      setTelegramAccess(access);
      setActionAlert({
        tone: 'success',
        text: 'Telegram community invitation generated successfully.',
      });
    } catch (err) {
      setActionAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to provision Telegram invitation.',
      });
    } finally {
      setIsRetryingTelegram(false);
    }
  };

  if (isLoadingCourse) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Course Player" title="Loading course..." />
        <LoadingPanel message="Loading your sequential Forex lessons..." />
      </div>
    );
  }

  if (courseError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Course Player" title="Course Player" />
        <ErrorState
          title="Unable to load course"
          message={courseError}
          onRetry={() => void loadCourseAndLessons()}
        />
      </div>
    );
  }

  if (!course || lessons.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Course Player"
          title={course?.title ?? 'Forex Trading Course'}
        />
        <EmptyState
          title="No published lessons available"
          description="Lessons will appear here as soon as they are published by an administrator."
        />
      </div>
    );
  }

  const completedCount = courseProgress?.completed_lessons ?? 0;
  const totalLessons = courseProgress?.total_lessons ?? lessons.length;
  const overallPercent = courseProgress?.progress_percentage ?? 0;
  const isCourseCompleted = Boolean(
    courseProgress?.course_completed || completionResult?.course_completed,
  );
  const isCurrentLessonCompleted = Boolean(
    lessonDetail?.progress.completed || currentSummary?.completed,
  );
  const activeModuleName = lessonDetail?.module_id
    ? moduleNameById.get(lessonDetail.module_id)
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Course Player"
        title={course.title}
        description={`${completedCount} of ${totalLessons} lessons completed`}
      />

      {/* Overall Course Progress Bar */}
      <Card padding="sm">
        <ProgressBar
          value={overallPercent}
          label={`Overall course progress (${completedCount}/${totalLessons} lessons)`}
        />
      </Card>

      {isCourseCompleted && (
        <Card
          padding="md"
          className="border-green-200 bg-green-50 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-[#10243A]">
                Course completed — Telegram community unlocked
              </p>
              <p className="text-xs sm:text-sm text-[#15803D]">
                {telegramAccess?.invitation_status === 'joined'
                  ? 'You have already joined the private Hilton.zw Telegram community.'
                  : telegramAccess?.invitation_link
                    ? 'Use your authorized single-use link to join the private channel.'
                    : completionResult?.telegram_provisioning_error ||
                      'Request your private Telegram community invitation below.'}
              </p>
            </div>
          </div>

          <div className="shrink-0 w-full sm:w-auto">
            {telegramAccess?.invitation_link &&
            telegramAccess.invitation_status === 'issued' ? (
              <a
                href={telegramAccess.invitation_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors"
              >
                Join Telegram Channel
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            ) : telegramAccess?.invitation_status !== 'joined' &&
              telegramAccess?.invitation_status !== 'revoked' ? (
              <Button
                variant="primary"
                size="sm"
                isLoading={isRetryingTelegram}
                onClick={() => void handleRetryTelegram()}
                className="w-full sm:w-auto"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Get Telegram Invite
              </Button>
            ) : null}
          </div>
        </Card>
      )}

      {actionAlert && (
        <StatusAlert tone={actionAlert.tone} message={actionAlert.text} />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Mux Private Video Player & Active Lesson */}
        <div className="lg:col-span-8 space-y-5 sm:space-y-6 min-w-0">
          {isLoadingLesson || !lessonDetail ? (
            <LoadingPanel message="Loading lesson and authorized Mux playback..." />
          ) : (
            <>
              {/* Video Player Frame */}
              <Card padding="none" className="overflow-hidden">
                {playback?.playback ? (
                  <MuxLessonPlayer
                    key={lessonDetail.id}
                    lessonId={lessonDetail.id}
                    title={lessonDetail.title}
                    playback={playback.playback}
                    initialPositionSeconds={lastPositionSeconds}
                    onRefreshToken={handleRefreshPlaybackToken}
                    onPlayStateChange={(playing) => {
                      setIsPlaying(playing);
                      if (!playing) {
                        void sendHeartbeatNow();
                      }
                    }}
                    onTimeUpdate={(seconds, rate) => {
                      currentTimeRef.current = seconds;
                      playbackRateRef.current = rate;
                    }}
                    onEnded={handleVideoEnded}
                  />
                ) : (
                  <div className="relative min-h-[230px] sm:min-h-0 aspect-video w-full bg-[#10243A] text-white flex flex-col justify-between gap-3 p-3 xs:p-4 sm:p-6 overflow-hidden">
                    <img
                      src={FOREX_MEDIA.playerBackdrop.url}
                      alt={FOREX_MEDIA.playerBackdrop.alt}
                      className="absolute inset-0 h-full w-full object-cover object-center opacity-25"
                    />
                    <div
                      className="absolute inset-0 bg-[#10243A]/80"
                      aria-hidden="true"
                    />

                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] sm:text-xs font-medium text-white">
                        Lesson {lessonDetail.sequence_number} of {totalLessons}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] sm:text-xs font-medium text-white">
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {formatDurationSeconds(lessonDetail.duration_seconds)}
                      </span>
                    </div>

                    <div className="relative z-10 flex flex-col items-center justify-center text-center px-2 sm:px-4 space-y-2 sm:space-y-3">
                      <span className="flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-white/10 text-white shrink-0">
                        {lessonDetail.video_status === 'processing' ||
                        lessonDetail.video_status === 'uploading' ? (
                          <Loader2
                            className="h-5 w-5 sm:h-6 sm:w-6 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Film className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                        )}
                      </span>
                      <p className="text-sm sm:text-base font-semibold leading-snug break-words max-w-full">
                        {lessonDetail.title}
                      </p>
                      <p className="max-w-md text-[11px] sm:text-xs leading-relaxed text-slate-300">
                        {playbackError
                          ? playbackError
                          : lessonDetail.video_status === 'processing' ||
                              lessonDetail.video_status === 'uploading'
                            ? 'This lesson video is currently being processed. Please check back in a few moments.'
                            : lessonDetail.video_status === 'errored'
                              ? 'This video encountered a processing issue. An administrator has been notified.'
                              : 'No video has been attached to this lesson yet. An administrator can upload a private lesson video from Course & Lesson Management.'}
                      </p>
                    </div>

                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-300 tabular-nums">
                      <span>Watched: {formatClockTime(watchedSeconds)}</span>
                      <span>
                        Duration: {formatClockTime(lessonDetail.duration_seconds)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Server Watch-Session Status Strip */}
                <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 xs:px-4 sm:px-6 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs font-medium text-[#10243A] break-words">
                      Verified watch progress: {Math.round(lessonProgressPct)}% (
                      {formatClockTime(watchedSeconds)} /{' '}
                      {formatClockTime(lessonDetail.duration_seconds)})
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      {isCurrentLessonCompleted
                        ? 'Completed and verified by backend'
                        : isPlaying
                          ? `Tracking active video playback · requires at least ${requiredPct}% verified watch time`
                          : lastPositionSeconds > 0
                            ? `Saved resume position: ${formatClockTime(lastPositionSeconds)}`
                            : `Press play to begin · requires at least ${requiredPct}% verified watch time`}
                    </p>
                  </div>

                  {playbackError && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void loadSelectedLesson(lessonDetail.id)}
                      className="w-full sm:w-auto shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry Video
                    </Button>
                  )}
                </div>
              </Card>

              {/* Mobile & Tablet Quick-Access Lesson Switcher (<1024px) */}
              <Card padding="none" className="lg:hidden overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMobileLessonsOpen((prev) => !prev)}
                  aria-expanded={mobileLessonsOpen}
                  aria-controls="mobile-lesson-list"
                  className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F8FAFC] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListVideo
                      className="h-4 w-4 text-[#2563EB] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-[#10243A] truncate">
                      Course Lessons ({completedCount}/{totalLessons} done)
                    </span>
                  </span>
                  {mobileLessonsOpen ? (
                    <ChevronUp
                      className="h-4 w-4 text-[#64748B] shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronDown
                      className="h-4 w-4 text-[#64748B] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {mobileLessonsOpen && (
                  <div
                    id="mobile-lesson-list"
                    className="border-t border-[#E2E8F0] p-3.5 xs:p-4 space-y-2.5 max-h-[60vh] overflow-y-auto"
                    role="list"
                    aria-label="Course lessons"
                  >
                    {lessons.map((lesson) => (
                      <div key={lesson.id} role="listitem">
                        <LessonItem
                          number={lesson.sequence_number}
                          title={lesson.title}
                          duration={formatDurationSeconds(lesson.duration_seconds)}
                          status={
                            lesson.status === 'unlocked'
                              ? 'current'
                              : lesson.status
                          }
                          isSelected={lesson.id === selectedLessonId}
                          onSelect={() => {
                            setSelectedLessonId(lesson.id);
                            setMobileLessonsOpen(false);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Lesson Details */}
              <Card padding="lg" className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                      {activeModuleName ? `${activeModuleName} · ` : ''}
                      Lesson {lessonDetail.sequence_number} ·{' '}
                      {formatDurationSeconds(lessonDetail.duration_seconds)}
                    </p>
                    <h2 className="text-lg sm:text-xl font-semibold text-[#10243A] break-words">
                      {lessonDetail.title}
                    </h2>
                  </div>

                  <Badge tone={isCurrentLessonCompleted ? 'success' : 'primary'}>
                    {isCurrentLessonCompleted ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Completed
                      </>
                    ) : (
                      'In Progress'
                    )}
                  </Badge>
                </div>

                <p className="text-sm sm:text-base leading-relaxed text-[#64748B]">
                  {lessonDetail.description}
                </p>

                <ProgressBar
                  value={lessonProgressPct}
                  label="Lesson watch progress"
                  size="sm"
                />

                {/* Compulsory 10-Question Lesson Assessment Panel */}
                {(() => {
                  const isVideoDone = Boolean(
                    lessonDetail.progress.video_completed ||
                      lessonDetail.progress.completed ||
                      assessmentOverview?.video_completed,
                  );
                  const isQuizPassed = Boolean(
                    lessonDetail.progress.assessment_passed ||
                      lessonDetail.progress.completed ||
                      assessmentOverview?.assessment_passed,
                  );

                  return (
                    <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/45 p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-[#BFDBFE] text-[#2563EB]"
                            aria-hidden="true"
                          >
                            <ClipboardCheck className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-[#10243A]">
                              Compulsory 10-Question Lesson Assessment
                            </h3>
                            <p className="text-xs text-[#64748B]">
                              Pass mark:{' '}
                              {assessmentOverview?.required_pass_percentage ?? 70}
                              % · Required to unlock the next lesson
                            </p>
                          </div>
                        </div>

                        <Badge
                          tone={
                            isQuizPassed
                              ? 'success'
                              : isVideoDone
                                ? 'primary'
                                : 'neutral'
                          }
                        >
                          {isQuizPassed
                            ? 'Passed'
                            : isVideoDone
                              ? 'Ready to Start'
                              : 'Watch Video First'}
                        </Badge>
                      </div>

                      {assessmentOverview?.latest_attempt && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                          <span>
                            Attempts: <strong>{assessmentOverview.attempt_count}</strong>
                          </span>
                          <span>
                            Latest score:{' '}
                            <strong>
                              {Math.round(
                                assessmentOverview.latest_attempt.score_percentage,
                              )}
                              %
                            </strong>
                          </span>
                          {assessmentOverview.highest_score !== null && (
                            <span>
                              Highest:{' '}
                              <strong>
                                {Math.round(assessmentOverview.highest_score)}%
                              </strong>
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {isVideoDone && assessmentOverview?.can_start && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            isLoading={isStartingAssessment}
                            onClick={() => void handleStartAssessment()}
                          >
                            <ClipboardCheck
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            {isQuizPassed
                              ? 'Retake Assessment'
                              : assessmentOverview.attempt_count > 0
                                ? 'Retry Assessment'
                                : 'Start Assessment'}
                          </Button>
                        )}

                        {isVideoDone &&
                          assessmentOverview &&
                          !assessmentOverview.assessment_published && (
                            <p className="text-xs text-amber-700 font-medium">
                              This lesson&apos;s 10-question assessment is being
                              finalized by the instructor.
                            </p>
                          )}

                        {assessmentOverview?.latest_attempt && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            isLoading={isLoadingReview}
                            onClick={() => void handleViewLatestAssessmentResult()}
                          >
                            View Latest Results
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Sequential Navigation Controls */}
                <div className="flex flex-col gap-3 border-t border-[#E2E8F0] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    variant="outline"
                    size="md"
                    disabled={!previousLesson}
                    onClick={() =>
                      previousLesson && setSelectedLessonId(previousLesson.id)
                    }
                    className="w-full sm:w-auto"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Previous Lesson
                  </Button>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
                    {!(
                      lessonDetail.progress.video_completed ||
                      lessonDetail.progress.completed
                    ) && (
                      <Button
                        variant="secondary"
                        size="md"
                        isLoading={isCompleting}
                        disabled={!session || lessonProgressPct < requiredPct}
                        onClick={() => void handleCompleteLesson()}
                        className="w-full sm:w-auto"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Verify Video Completion
                      </Button>
                    )}

                    <Button
                      variant="primary"
                      size="md"
                      disabled={!nextLesson || !isNextUnlocked}
                      onClick={() =>
                        nextLesson &&
                        isNextUnlocked &&
                        setSelectedLessonId(nextLesson.id)
                      }
                      className="w-full sm:w-auto"
                    >
                      {nextLesson && !isNextUnlocked ? (
                        <>
                          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                          Next Locked
                        </>
                      ) : (
                        <>
                          Next Lesson
                          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {nextLesson && !isNextUnlocked && (
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Watch at least {requiredPct}% of this lesson to verify completion
                    and unlock Lesson {nextLesson.sequence_number}:{' '}
                    <span className="font-medium text-[#0F172A]">
                      {nextLesson.title}
                    </span>
                    .
                  </p>
                )}
              </Card>
            </>
          )}
        </div>

        {/* Right: Backend-Controlled Sequential Lesson List (Sticky on Laptop/Desktop) */}
        <div className="hidden lg:block lg:col-span-4 lg:sticky lg:top-8 min-w-0">
          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#10243A]">
                Course Lessons
              </h2>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                {completedCount}/{totalLessons} done
              </span>
            </div>

            <div className="space-y-2.5" role="list" aria-label="Course lessons">
              {lessons.map((lesson) => (
                <div key={lesson.id} role="listitem">
                  <LessonItem
                    number={lesson.sequence_number}
                    title={lesson.title}
                    duration={formatDurationSeconds(lesson.duration_seconds)}
                    status={
                      lesson.status === 'unlocked' ? 'current' : lesson.status
                    }
                    isSelected={lesson.id === selectedLessonId}
                    onSelect={() => setSelectedLessonId(lesson.id)}
                  />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <LessonAssessmentModal
        key={activeAttempt?.attempt_id ?? reviewResult?.attempt_id ?? 'closed'}
        open={assessmentModalOpen}
        attempt={activeAttempt}
        initialResult={reviewResult}
        onClose={() => {
          setAssessmentModalOpen(false);
          setActiveAttempt(null);
          setReviewResult(null);
        }}
        onSubmitted={(graded) => void handleAssessmentSubmitted(graded)}
        onRetry={handleStartAssessment}
        hasNextLesson={Boolean(nextLesson)}
        onContinueNextLesson={() => {
          if (nextLesson) setSelectedLessonId(nextLesson.id);
        }}
      />
    </div>
  );
}
