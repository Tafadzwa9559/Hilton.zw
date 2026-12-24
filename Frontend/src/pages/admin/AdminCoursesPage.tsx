import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  startMuxDirectUpload,
  type MuxUploadHandle,
} from '../../lib/muxUploader';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  Film,
  FolderPlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { MuxLessonPlayer } from '../../components/video/MuxLessonPlayer';
import { FOREX_MEDIA } from '../../assets';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../services/api';
import {
  isSuperAdminRole,
  type ApiAuthorizedPlayback,
  type ApiCourse,
  type ApiCourseModule,
  type ApiLesson,
  type ApiVideoProcessingStatus,
} from '../../types/api';
import { formatDurationSeconds } from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

interface ActiveUploadState {
  lessonId: string;
  fileName: string;
  progress: number;
  uploadHandle: MuxUploadHandle;
}

/**
 * Automatically extracts exact video duration (in seconds) from a locally
 * selected video file via HTML5 media metadata. Mux's authoritative processed
 * duration subsequently updates the lesson once transcoding finishes.
 */
function detectLocalVideoDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const dur =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.max(1, Math.round(video.duration))
          : 0;
      cleanup();
      resolve(dur);
    };

    video.onerror = () => {
      cleanup();
      resolve(0);
    };

    video.src = url;
  });
}

function getVideoStatusBadge(status: ApiVideoProcessingStatus): {
  label: string;
  tone: 'success' | 'primary' | 'amber' | 'neutral';
} {
  switch (status) {
    case 'ready':
      return { label: 'Video Ready', tone: 'success' };
    case 'processing':
      return { label: 'Processing in Mux', tone: 'primary' };
    case 'uploading':
      return { label: 'Uploading', tone: 'primary' };
    case 'waiting_upload':
      return { label: 'Awaiting Upload', tone: 'amber' };
    case 'errored':
      return { label: 'Processing Error', tone: 'amber' };
    default:
      return { label: 'No Video', tone: 'neutral' };
  }
}

export function AdminCoursesPage() {
  useDocumentTitle('Course & Video Management');
  const { profile } = useAuth();
  const isSuperAdmin = isSuperAdminRole(profile?.role);

  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [modules, setModules] = useState<ApiCourseModule[]>([]);
  const [lessons, setLessons] = useState<ApiLesson[]>([]);

  const [courseTitle, setCourseTitle] = useState('');
  const [courseDescription, setCourseDescription] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [alert, setAlert] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [isSavingCourse, setIsSavingCourse] = useState(false);
  const [isTogglingPublish, setIsTogglingPublish] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [syncingLessonId, setSyncingLessonId] = useState<string | null>(null);

  // Module creation state
  const [showAddModule, setShowAddModule] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [isCreatingModule, setIsCreatingModule] = useState(false);

  // New Lesson + optional immediate Mux video upload state
  const [isAddingLesson, setIsAddingLesson] = useState(false);
  const [isCreatingLesson, setIsCreatingLesson] = useState(false);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonModuleId, setNewLessonModuleId] = useState('');
  const [newLessonOrder, setNewLessonOrder] = useState('1');
  const [newLessonDescription, setNewLessonDescription] = useState('');
  const [newLessonPublished, setNewLessonPublished] = useState(false);
  const [newLessonVideoFile, setNewLessonVideoFile] = useState<File | null>(null);
  const [detectedNewDurationSeconds, setDetectedNewDurationSeconds] =
    useState<number>(0);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit Lesson state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editModuleId, setEditModuleId] = useState('');
  const [isSavingLessonEdit, setIsSavingLessonEdit] = useState(false);

  // Active Direct Upload (Browser -> Mux directly via UpChunk)
  const [activeUpload, setActiveUpload] = useState<ActiveUploadState | null>(null);
  const activeUploadRef = useRef<ActiveUploadState | null>(null);
  activeUploadRef.current = activeUpload;

  // Signed Admin Preview Modal / Panel
  const [previewLesson, setPreviewLesson] = useState<ApiLesson | null>(null);
  const [previewPlayback, setPreviewPlayback] =
    useState<ApiAuthorizedPlayback | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  const course = courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null;

  const loadCourseDetails = useCallback(async (targetCourse: ApiCourse) => {
    setCourseTitle(targetCourse.title);
    setCourseDescription(targetCourse.description);
    const [courseLessons, courseModules] = await Promise.all([
      adminApi.getCourseLessons(targetCourse.id),
      adminApi.listCourseModules(targetCourse.id).catch(() => []),
    ]);
    setLessons(courseLessons);
    setModules(courseModules);
    const nextOrder =
      courseLessons.reduce((max, l) => Math.max(max, l.sequence_number), 0) + 1;
    setNewLessonOrder(String(nextOrder));
  }, []);

  const loadCourseData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await adminApi.listCourses();
      setCourses(list);
      const primary = list[0] ?? null;
      if (primary) {
        setSelectedCourseId(primary.id);
        await loadCourseDetails(primary);
      } else {
        setSelectedCourseId('');
        setLessons([]);
        setModules([]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Forex course management data.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [loadCourseDetails]);

  useEffect(() => {
    void loadCourseData();
  }, [loadCourseData]);

  // Clean up any in-flight UpChunk upload if unmounted.
  useEffect(() => {
    return () => {
      activeUploadRef.current?.uploadHandle.abort();
    };
  }, []);

  // Poll Mux processing status every 5s when any lesson is processing.
  useEffect(() => {
    const processingLessons = lessons.filter(
      (l) => l.video_status === 'processing' || l.video_status === 'waiting_upload',
    );
    if (processingLessons.length === 0 || activeUpload) return;

    const timer = window.setInterval(() => {
      for (const item of processingLessons) {
        void adminApi
          .syncLessonVideoStatus(item.id)
          .then((res) => {
            setLessons((prev) =>
              prev.map((l) => (l.id === item.id ? res.lesson : l)),
            );
          })
          .catch(() => {
            // Ignore transient polling failures.
          });
      }
    }, 5_000);

    return () => window.clearInterval(timer);
  }, [lessons, activeUpload]);

  const handleSelectCourse = async (courseId: string) => {
    setSelectedCourseId(courseId);
    const chosen = courses.find((c) => c.id === courseId);
    if (chosen) {
      await loadCourseDetails(chosen);
    }
  };

  const handleSaveCourse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!course) return;
    setIsSavingCourse(true);
    setAlert(null);

    try {
      const updated = await adminApi.updateCourse(course.id, {
        title: courseTitle.trim(),
        description: courseDescription.trim(),
      });
      setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setAlert({ tone: 'success', text: 'Course details saved.' });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to save course details.',
      });
    } finally {
      setIsSavingCourse(false);
    }
  };

  const handleTogglePublished = async () => {
    if (!course) return;
    setIsTogglingPublish(true);
    setAlert(null);

    try {
      const updated = await adminApi.setCoursePublished(
        course.id,
        !course.published,
      );
      setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setAlert({
        tone: 'success',
        text: updated.published
          ? 'Course is now published for students.'
          : 'Course has been unpublished (draft mode).',
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to update course publication status.',
      });
    } finally {
      setIsTogglingPublish(false);
    }
  };

  const handleCreateModule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!course || newModuleTitle.trim().length < 2) return;
    setIsCreatingModule(true);
    setAlert(null);

    try {
      const nextSeq =
        modules.reduce((max, m) => Math.max(max, m.sequence_number), 0) + 1;
      const created = await adminApi.createModule(course.id, {
        title: newModuleTitle.trim(),
        sequence_number: nextSeq,
      });
      setModules((prev) => [...prev, created]);
      setNewModuleTitle('');
      setShowAddModule(false);
      setAlert({
        tone: 'success',
        text: `Module "${created.title}" added.`,
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to create module.',
      });
    } finally {
      setIsCreatingModule(false);
    }
  };

  const startDirectMuxUpload = useCallback(
    async (lesson: ApiLesson, file: File) => {
      if (!isSuperAdmin) {
        setAlert({
          tone: 'error',
          text: 'Only authenticated Super Admin accounts can upload or replace Mux video assets.',
        });
        return;
      }

      if (activeUploadRef.current) {
        setAlert({
          tone: 'error',
          text: 'Wait for the current video upload to finish or cancel it before starting another.',
        });
        return;
      }

      setAlert(null);

      try {
        const localDurationSeconds = await detectLocalVideoDurationSeconds(file);
        if (localDurationSeconds > 0 && localDurationSeconds !== lesson.duration_seconds) {
          void adminApi
            .updateLesson(lesson.id, { duration_seconds: localDurationSeconds })
            .catch(() => undefined);
        }

        const directUpload = await adminApi.createMuxUpload({
          lesson_id: lesson.id,
          cors_origin: window.location.origin,
        });

        setLessons((prev) =>
          prev.map((item) =>
            item.id === lesson.id
              ? {
                  ...item,
                  duration_seconds:
                    localDurationSeconds > 0
                      ? localDurationSeconds
                      : item.duration_seconds,
                  mux_upload_id: directUpload.upload_id,
                  mux_asset_id: null,
                  mux_playback_id: null,
                  video_status: 'uploading',
                  video_error_message: null,
                }
              : item,
          ),
        );

        const uploadHandle = startMuxDirectUpload({
          uploadUrl: directUpload.upload_url,
          file,
          onProgress: (pct) => {
            setActiveUpload((prev) =>
              prev && prev.lessonId === lesson.id ? { ...prev, progress: pct } : prev,
            );
          },
          onError: (errMsg) => {
            setActiveUpload(null);
            setLessons((prev) =>
              prev.map((item) =>
                item.id === lesson.id
                  ? {
                      ...item,
                      video_status: 'errored',
                      video_error_message: errMsg,
                    }
                  : item,
              ),
            );
            setAlert({
              tone: 'error',
              text: errMsg,
            });
          },
          onSuccess: () => {
            setActiveUpload(null);
            setLessons((prev) =>
              prev.map((item) =>
                item.id === lesson.id
                  ? { ...item, video_status: 'processing', video_error_message: null }
                  : item,
              ),
            );
            setAlert({
              tone: 'success',
              text: `"${file.name}" uploaded directly to Mux. Processing with signed playback policy — status will update automatically once ready.`,
            });
          },
        });

        setActiveUpload({
          lessonId: lesson.id,
          fileName: file.name,
          progress: 0,
          uploadHandle,
        });
      } catch (err) {
        setActiveUpload(null);
        setAlert({
          tone: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Unable to start Mux direct upload.',
        });
      }
    },
    [isSuperAdmin],
  );

  const handleCancelActiveUpload = async () => {
    const current = activeUploadRef.current;
    if (!current) return;

    current.uploadHandle.abort();
    setActiveUpload(null);

    try {
      const updated = await adminApi.cancelLessonUpload(current.lessonId);
      setLessons((prev) =>
        prev.map((item) => (item.id === current.lessonId ? updated : item)),
      );
      setAlert({ tone: 'info', text: 'Video upload cancelled.' });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to cancel upload.',
      });
    }
  };

  const handleAddLesson = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!course) return;

    const trimmedTitle = newLessonTitle.trim();
    const seqOrder = Number(newLessonOrder);

    if (trimmedTitle.length < 3) {
      setFormError('Lesson title must be at least 3 characters.');
      return;
    }
    if (!Number.isInteger(seqOrder) || seqOrder < 1) {
      setFormError('Lesson order must be a positive whole number.');
      return;
    }

    setIsCreatingLesson(true);
    setFormError(null);
    setAlert(null);

    try {
      const detectedSeconds =
        detectedNewDurationSeconds > 0
          ? detectedNewDurationSeconds
          : newLessonVideoFile
            ? await detectLocalVideoDurationSeconds(newLessonVideoFile)
            : 0;

      const created = await adminApi.createLesson({
        course_id: course.id,
        module_id: newLessonModuleId || null,
        title: trimmedTitle,
        description: newLessonDescription.trim(),
        duration_seconds: detectedSeconds,
        sequence_number: seqOrder,
        published: newLessonPublished,
      });

      const nextList = [...lessons, created].sort(
        (a, b) => a.sequence_number - b.sequence_number,
      );
      setLessons(nextList);

      const fileToUpload = newLessonVideoFile;
      setNewLessonTitle('');
      setNewLessonDescription('');
      setDetectedNewDurationSeconds(0);
      setNewLessonOrder(
        String(nextList.reduce((m, l) => Math.max(m, l.sequence_number), 0) + 1),
      );
      setNewLessonPublished(false);
      setNewLessonVideoFile(null);
      setIsAddingLesson(false);

      setAlert({
        tone: 'success',
        text: `Added Lesson ${created.sequence_number}: "${created.title}".`,
      });

      if (fileToUpload) {
        await startDirectMuxUpload(created, fileToUpload);
      }
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to create lesson.',
      });
    } finally {
      setIsCreatingLesson(false);
    }
  };

  const startEditingLesson = (lesson: ApiLesson) => {
    setEditingLessonId(lesson.id);
    setEditTitle(lesson.title);
    setEditDescription(lesson.description);
    setEditModuleId(lesson.module_id ?? '');
    setAlert(null);
  };

  const handleSaveLessonEdit = async (lessonId: string) => {
    setIsSavingLessonEdit(true);
    setAlert(null);
    try {
      const updated = await adminApi.updateLesson(lessonId, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        module_id: editModuleId || null,
      });
      setLessons((prev) => prev.map((l) => (l.id === lessonId ? updated : l)));
      setEditingLessonId(null);
      setAlert({ tone: 'success', text: `Updated "${updated.title}".` });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to update lesson.',
      });
    } finally {
      setIsSavingLessonEdit(false);
    }
  };

  const handleToggleLessonPublished = async (lesson: ApiLesson) => {
    setAlert(null);
    try {
      const updated = await adminApi.updateLesson(lesson.id, {
        published: !lesson.published,
      });
      setLessons((prev) => prev.map((l) => (l.id === lesson.id ? updated : l)));
      setAlert({
        tone: 'success',
        text: `"${updated.title}" marked as ${updated.published ? 'Published' : 'Draft'}.`,
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to update lesson status.',
      });
    }
  };

  const handleSyncLessonVideo = async (lesson: ApiLesson) => {
    setSyncingLessonId(lesson.id);
    setAlert(null);
    try {
      const res = await adminApi.syncLessonVideoStatus(lesson.id);
      setLessons((prev) => prev.map((l) => (l.id === lesson.id ? res.lesson : l)));
      setAlert({
        tone: 'info',
        text: `Synced "${res.lesson.title}": status is now ${res.lesson.video_status}.`,
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to sync video status from Mux.',
      });
    } finally {
      setSyncingLessonId(null);
    }
  };

  const handlePreviewLesson = async (lesson: ApiLesson) => {
    setLoadingPreviewId(lesson.id);
    setAlert(null);
    try {
      const res = await adminApi.getLessonPreview(lesson.id);
      if (!res.playback) {
        setAlert({
          tone: 'info',
          text: 'This lesson video is not ready for preview yet.',
        });
        return;
      }
      setPreviewLesson(res.lesson);
      setPreviewPlayback(res.playback);
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to load signed video preview.',
      });
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleDeleteVideo = async (lesson: ApiLesson) => {
    if (!isSuperAdmin) {
      setAlert({
        tone: 'error',
        text: 'Only Super Admin accounts can delete Mux video assets.',
      });
      return;
    }
    setAlert(null);
    try {
      const updated = await adminApi.deleteLessonVideo(lesson.id);
      setLessons((prev) => prev.map((l) => (l.id === lesson.id ? updated : l)));
      if (previewLesson?.id === lesson.id) {
        setPreviewLesson(null);
        setPreviewPlayback(null);
      }
      setAlert({
        tone: 'success',
        text: `Deleted private Mux video from "${lesson.title}".`,
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete video.',
      });
    }
  };

  const handleDeleteLesson = async (lesson: ApiLesson) => {
    if (!isSuperAdmin) {
      setAlert({
        tone: 'error',
        text: 'Only Super Admin accounts can delete lessons and attached video assets.',
      });
      return;
    }
    setAlert(null);
    try {
      await adminApi.deleteLesson(lesson.id);
      setLessons((prev) => prev.filter((l) => l.id !== lesson.id));
      if (previewLesson?.id === lesson.id) {
        setPreviewLesson(null);
        setPreviewPlayback(null);
      }
      setAlert({
        tone: 'success',
        text: `Deleted lesson "${lesson.title}".`,
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete lesson.',
      });
    }
  };

  const handleMoveLesson = async (index: number, direction: -1 | 1) => {
    if (!course) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= lessons.length) return;

    const reordered = [...lessons];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setIsReordering(true);
    setAlert(null);

    try {
      const updated = await adminApi.reorderLessons(
        course.id,
        reordered.map((l) => l.id),
      );
      setLessons(updated);
      setAlert({ tone: 'success', text: 'Lesson order saved.' });
    } catch (err) {
      setAlert({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to reorder lessons.',
      });
    } finally {
      setIsReordering(false);
    }
  };

  const moduleNameById = new Map(modules.map((m) => [m.id, m.title]));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Course & Private Video Management"
        description="Organise modules and sequential lessons, and upload private videos directly to Mux with signed-only playback."
        actions={
          course ? (
            <div className="flex flex-col xs:flex-row gap-2 w-full sm:w-auto">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAddModule((prev) => !prev)}
                className="w-full xs:w-auto"
              >
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
                {showAddModule ? 'Close Module' : 'Add Module'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsAddingLesson((prev) => !prev)}
                className="w-full xs:w-auto"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {isAddingLesson ? 'Close Form' : 'Add Lesson'}
              </Button>
            </div>
          ) : null
        }
      />

      {alert && <StatusAlert tone={alert.tone} message={alert.text} />}

      {!isSuperAdmin && (
        <StatusAlert
          tone="info"
          message="You are signed in as an administrator. Creating, replacing, or deleting Mux video assets is restricted to Super Admin accounts."
        />
      )}

      {/* Active Direct Upload Progress Banner */}
      {activeUpload && (
        <Card padding="md" className="border-[#BFDBFE] bg-[#EFF6FF]/60 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <Loader2
                className="h-4 w-4 animate-spin text-[#2563EB] shrink-0"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-[#10243A] truncate">
                Uploading directly to Mux: {activeUpload.fileName}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleCancelActiveUpload()}
              className="w-full sm:w-auto shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel Upload
            </Button>
          </div>
          <ProgressBar
            value={activeUpload.progress}
            label="Direct upload progress (Browser → Mux)"
            size="sm"
          />
        </Card>
      )}

      {/* Signed Admin Video Preview Panel */}
      {previewLesson && previewPlayback && (
        <Card padding="none" className="overflow-hidden border-[#BFDBFE]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                Signed Admin Video Preview
              </p>
              <p className="text-sm font-semibold text-[#10243A] truncate">
                Lesson {previewLesson.sequence_number}: {previewLesson.title}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPreviewLesson(null);
                setPreviewPlayback(null);
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Close Preview
            </Button>
          </div>
          <MuxLessonPlayer
            key={`admin-preview-${previewLesson.id}`}
            lessonId={previewLesson.id}
            title={previewLesson.title}
            playback={previewPlayback}
            onRefreshToken={async () => {
              const res = await adminApi.getLessonPreview(previewLesson.id);
              return res.playback;
            }}
          />
        </Card>
      )}

      {isLoading ? (
        <LoadingPanel message="Loading Forex course, modules, and lessons..." />
      ) : error ? (
        <ErrorState
          title="Unable to load course management"
          message={error}
          onRetry={() => void loadCourseData()}
        />
      ) : !course ? (
        <EmptyState
          title="No course configured yet"
          description="Create or seed your initial Forex trading course to start adding modules and private Mux videos."
        />
      ) : (
        <>
          {/* Course Selector (supports future multi-course expansion cleanly) */}
          {courses.length > 1 && (
            <Card padding="sm">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor="admin-course-select"
                  className="text-sm font-medium text-[#10243A]"
                >
                  Active Course
                </label>
                <select
                  id="admin-course-select"
                  value={course.id}
                  onChange={(e) => void handleSelectCourse(e.target.value)}
                  className="min-h-[44px] w-full sm:w-80 rounded-lg border border-[#E2E8F0] bg-white px-3 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </Card>
          )}

          {/* Course Overview & Edit Form */}
          <Card padding="none" className="overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="relative lg:col-span-4 aspect-[16/9] lg:aspect-auto bg-[#10243A]">
                <img
                  src={course.thumbnail_url || FOREX_MEDIA.courseCover.url}
                  alt={FOREX_MEDIA.courseCover.alt}
                  className="h-full w-full object-cover object-center"
                />
              </div>

              <form
                onSubmit={(e) => void handleSaveCourse(e)}
                className="lg:col-span-8 p-4 xs:p-5 sm:p-6 space-y-4 min-w-0"
              >
                <div className="flex flex-col xs:flex-row xs:items-start xs:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={course.published ? 'success' : 'neutral'}>
                        {course.published ? 'Published' : 'Draft'}
                      </Badge>
                      <span className="text-xs font-medium text-[#64748B]">
                        Mux Signed Playback Enabled
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-semibold text-[#10243A] break-words">
                      {course.title}
                    </h2>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    isLoading={isTogglingPublish}
                    onClick={() => void handleTogglePublished()}
                    className="w-full xs:w-auto shrink-0"
                  >
                    {course.published ? 'Unpublish' : 'Publish Course'}
                  </Button>
                </div>

                <Input
                  label="Course title"
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  required
                />

                <div className="space-y-1.5">
                  <label
                    htmlFor="course-description"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Course description
                  </label>
                  <textarea
                    id="course-description"
                    rows={3}
                    value={courseDescription}
                    onChange={(e) => setCourseDescription(e.target.value)}
                    className="block w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                </div>

                <div className="flex flex-col xs:flex-row xs:items-center xs:justify-between gap-3 border-t border-[#E2E8F0] pt-3.5">
                  <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-[#64748B]">
                    <Layers
                      className="h-4 w-4 text-[#2563EB] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[#0F172A]">
                      {modules.length}
                    </span>{' '}
                    modules ·{' '}
                    <span className="font-medium text-[#0F172A]">
                      {lessons.length}
                    </span>{' '}
                    lessons
                  </span>

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    isLoading={isSavingCourse}
                    className="w-full xs:w-auto"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save Changes
                  </Button>
                </div>
              </form>
            </div>
          </Card>

          {/* Add Module Form */}
          {showAddModule && (
            <Card padding="lg" className="space-y-4 border-[#BFDBFE]">
              <h2 className="text-base font-semibold text-[#10243A]">
                Add Course Module
              </h2>
              <form
                onSubmit={(e) => void handleCreateModule(e)}
                className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
              >
                <div className="flex-1">
                  <Input
                    label="Module title"
                    placeholder="e.g. Module 1: Forex Market Foundations"
                    value={newModuleTitle}
                    onChange={(e) => setNewModuleTitle(e.target.value)}
                    required
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={isCreatingModule}
                  className="w-full sm:w-auto shrink-0"
                >
                  Add Module
                </Button>
              </form>
            </Card>
          )}

          {/* Add Lesson + Optional Immediate Mux Direct Upload Form */}
          {isAddingLesson && (
            <Card padding="lg" className="space-y-4 border-[#BFDBFE]">
              <h2 className="text-base font-semibold text-[#10243A]">
                Add Sequential Lesson &amp; Upload Private Video
              </h2>
              <form
                onSubmit={(e) => void handleAddLesson(e)}
                noValidate
                className="space-y-4"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <Input
                      label="Lesson title"
                      placeholder="e.g. Reading Candlestick Charts"
                      value={newLessonTitle}
                      onChange={(e) => {
                        setNewLessonTitle(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      error={formError ?? undefined}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="new-lesson-module"
                      className="block text-sm font-medium text-[#0F172A]"
                    >
                      Module (optional)
                    </label>
                    <select
                      id="new-lesson-module"
                      value={newLessonModuleId}
                      onChange={(e) => setNewLessonModuleId(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                    >
                      <option value="">No module</option>
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.sequence_number}. {m.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Input
                      label="Lesson Order"
                      type="number"
                      min={1}
                      value={newLessonOrder}
                      onChange={(e) => setNewLessonOrder(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="new-lesson-desc"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Lesson description
                  </label>
                  <textarea
                    id="new-lesson-desc"
                    rows={2}
                    placeholder="Summarise the Forex concepts taught in this lesson..."
                    value={newLessonDescription}
                    onChange={(e) => setNewLessonDescription(e.target.value)}
                    className="block w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                  />
                </div>

                {isSuperAdmin && (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-2">
                    <p className="text-sm font-medium text-[#10243A]">
                      Lesson Video File (optional — uploads directly to Mux)
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Encrypted with signed-only playback policy. Duration is
                      updated automatically once Mux finishes processing.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#1E40AF] transition-colors">
                        <Upload className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                        <span>
                          {newLessonVideoFile
                            ? 'Change Video File'
                            : 'Select Video from Device'}
                        </span>
                        <input
                          type="file"
                          accept="video/*"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0] ?? null;
                            setNewLessonVideoFile(f);
                            setDetectedNewDurationSeconds(0);
                            if (f) {
                              void detectLocalVideoDurationSeconds(f).then((sec) => {
                                setDetectedNewDurationSeconds(sec);
                              });
                            }
                          }}
                        />
                      </label>
                      {newLessonVideoFile && (
                        <span className="inline-flex items-center gap-2 text-xs text-[#0F172A] break-all">
                          <Film className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                          {newLessonVideoFile.name} (
                          {(newLessonVideoFile.size / (1024 * 1024)).toFixed(1)} MB
                          {detectedNewDurationSeconds > 0
                            ? ` • ${formatDurationSeconds(detectedNewDurationSeconds)} detected`
                            : ''}
                          )
                          <button
                            type="button"
                            onClick={() => {
                              setNewLessonVideoFile(null);
                              setDetectedNewDurationSeconds(0);
                            }}
                            className="text-[#64748B] hover:text-red-600"
                            aria-label="Clear selected video"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <label className="inline-flex min-h-[36px] items-center gap-2 text-sm text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newLessonPublished}
                    onChange={(e) => setNewLessonPublished(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
                  />
                  Publish lesson immediately (recommended after video is Ready)
                </label>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                  <Button
                    variant="outline"
                    onClick={() => setIsAddingLesson(false)}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={isCreatingLesson}
                    className="w-full sm:w-auto"
                  >
                    {newLessonVideoFile
                      ? 'Create Lesson & Upload Video'
                      : 'Add Lesson to Sequence'}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Sequential Lessons & Private Mux Videos List */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-4 py-4 sm:px-6">
              <h2 className="text-base font-semibold text-[#10243A]">
                Course Lessons &amp; Private Mux Videos
              </h2>
              <p className="text-xs text-[#64748B]">
                Students unlock published lessons in sequence. All videos use Mux
                signed playback policies exclusively.
              </p>
            </div>

            {lessons.length === 0 ? (
              <div className="p-4 sm:p-6">
                <EmptyState
                  title="No lessons yet"
                  description="Add your first Forex lesson and upload its private video to build the course sequence."
                />
              </div>
            ) : (
              <ol className="divide-y divide-[#E2E8F0]">
                {lessons.map((lesson, index) => {
                  const statusBadge = getVideoStatusBadge(lesson.video_status);
                  const isUploadingThis = activeUpload?.lessonId === lesson.id;
                  const isEditingThis = editingLessonId === lesson.id;
                  const moduleTitle = lesson.module_id
                    ? moduleNameById.get(lesson.module_id)
                    : undefined;

                  return (
                    <li
                      key={lesson.id}
                      className="p-4 sm:px-6 sm:py-4 space-y-3 hover:bg-[#F8FAFC]/60 transition-colors"
                    >
                      {isEditingThis ? (
                        <div className="space-y-3 rounded-xl border border-[#BFDBFE] bg-white p-4">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                              <Input
                                label="Lesson title"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <span className="block text-sm font-medium text-[#0F172A]">
                                Video duration
                              </span>
                              <div className="flex min-h-[44px] items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-medium text-[#64748B]">
                                {lesson.duration_seconds > 0
                                  ? `${formatDurationSeconds(lesson.duration_seconds)} (auto-detected from video)`
                                  : 'Auto-detected once video is uploaded'}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-sm font-medium text-[#0F172A]">
                              Module
                            </label>
                            <select
                              value={editModuleId}
                              onChange={(e) => setEditModuleId(e.target.value)}
                              className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-base sm:text-sm text-[#0F172A]"
                            >
                              <option value="">No module</option>
                              {modules.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.sequence_number}. {m.title}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-sm font-medium text-[#0F172A]">
                              Description
                            </label>
                            <textarea
                              rows={2}
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="block w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-base sm:text-sm text-[#0F172A]"
                            />
                          </div>

                          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingLessonId(null)}
                              className="w-full sm:w-auto"
                            >
                              Cancel
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              isLoading={isSavingLessonEdit}
                              onClick={() => void handleSaveLessonEdit(lesson.id)}
                              className="w-full sm:w-auto"
                            >
                              <Save className="h-3.5 w-3.5" aria-hidden="true" />
                              Save Lesson
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-xs font-semibold text-[#2563EB] tabular-nums">
                              {lesson.sequence_number}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-[#0F172A] break-words">
                                  {lesson.title}
                                </p>
                                <Badge
                                  tone={lesson.published ? 'success' : 'neutral'}
                                >
                                  {lesson.published ? 'Published' : 'Draft'}
                                </Badge>
                                <Badge tone={statusBadge.tone}>
                                  {lesson.video_status === 'ready' ? (
                                    <CheckCircle2
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                  ) : lesson.video_status === 'processing' ||
                                    lesson.video_status === 'uploading' ? (
                                    <Loader2
                                      className="h-3 w-3 animate-spin"
                                      aria-hidden="true"
                                    />
                                  ) : lesson.video_status === 'errored' ? (
                                    <AlertCircle
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                  {statusBadge.label}
                                </Badge>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                                {moduleTitle && (
                                  <span className="font-medium text-[#10243A]">
                                    {moduleTitle}
                                  </span>
                                )}
                                <span>
                                  {lesson.duration_seconds > 0
                                    ? formatDurationSeconds(lesson.duration_seconds)
                                    : 'Duration auto-detected from video'}
                                </span>
                                {lesson.mux_asset_id && (
                                  <span className="inline-flex items-center gap-1 min-w-0">
                                    <Film
                                      className="h-3.5 w-3.5 text-[#2563EB] shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span className="break-all">
                                      Asset: {lesson.mux_asset_id}
                                    </span>
                                  </span>
                                )}
                              </div>

                              {lesson.video_error_message && (
                                <p className="text-xs text-red-600 break-words">
                                  Error: {lesson.video_error_message}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-10 lg:pl-0 shrink-0">
                            {lesson.video_status === 'ready' &&
                              lesson.mux_playback_id && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  isLoading={loadingPreviewId === lesson.id}
                                  onClick={() => void handlePreviewLesson(lesson)}
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  Preview
                                </Button>
                              )}

                            {(lesson.video_status === 'processing' ||
                              lesson.video_status === 'waiting_upload') && (
                              <Button
                                variant="outline"
                                size="sm"
                                isLoading={syncingLessonId === lesson.id}
                                onClick={() => void handleSyncLessonVideo(lesson)}
                              >
                                <RefreshCw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Sync Status
                              </Button>
                            )}

                            {isSuperAdmin && (
                              <label
                                className={`inline-flex min-h-[40px] sm:min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors ${
                                  isUploadingThis || Boolean(activeUpload)
                                    ? 'opacity-50 pointer-events-none'
                                    : ''
                                }`}
                              >
                                <Upload
                                  className="h-3.5 w-3.5 text-[#2563EB] shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {isUploadingThis
                                    ? `${activeUpload.progress}%`
                                    : lesson.mux_asset_id || lesson.mux_playback_id
                                      ? 'Replace Video'
                                      : 'Upload Video'}
                                </span>
                                <input
                                  type="file"
                                  accept="video/*"
                                  disabled={Boolean(activeUpload)}
                                  className="sr-only"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) void startDirectMuxUpload(lesson, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}

                            {isSuperAdmin &&
                              (lesson.mux_asset_id || lesson.mux_upload_id) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => void handleDeleteVideo(lesson)}
                                >
                                  Remove Video
                                </Button>
                              )}

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => startEditingLesson(lesson)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleToggleLessonPublished(lesson)}
                            >
                              {lesson.published ? 'Unpublish' : 'Publish'}
                            </Button>

                            <button
                              type="button"
                              disabled={index === 0 || isReordering}
                              onClick={() => void handleMoveLesson(index, -1)}
                              aria-label={`Move ${lesson.title} up`}
                              className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <ArrowUp className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={index === lessons.length - 1 || isReordering}
                              onClick={() => void handleMoveLesson(index, 1)}
                              aria-label={`Move ${lesson.title} down`}
                              className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <ArrowDown className="h-4 w-4" aria-hidden="true" />
                            </button>

                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteLesson(lesson)}
                                aria-label={`Delete ${lesson.title}`}
                                className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
