import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../services/api';
import {
  isSuperAdminRole,
  type ApiAdminAssessmentAnalytics,
  type ApiAdminAssessmentDetail,
  type ApiAdminQuestionWithOptions,
  type ApiAdminStudentSummary,
  type ApiAssessmentOptionLabel,
  type ApiAssessmentSettings,
  type ApiCourse,
  type ApiCourseModule,
  type ApiLesson,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { cn } from '../../utils/cn';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const OPTION_LABELS: ApiAssessmentOptionLabel[] = ['A', 'B', 'C', 'D'];

interface QuestionDraft {
  id: string | null;
  question_number: number;
  question_text: string;
  explanation: string;
  options: Record<ApiAssessmentOptionLabel, string>;
  correct_label: ApiAssessmentOptionLabel;
}

function emptyQuestionDraft(questionNumber: number): QuestionDraft {
  return {
    id: null,
    question_number: questionNumber,
    question_text: '',
    explanation: '',
    options: { A: '', B: '', C: '', D: '' },
    correct_label: 'A',
  };
}

function questionToDraft(q: ApiAdminQuestionWithOptions): QuestionDraft {
  const options: Record<ApiAssessmentOptionLabel, string> = {
    A: '',
    B: '',
    C: '',
    D: '',
  };
  let correctLabel: ApiAssessmentOptionLabel = 'A';
  for (const opt of q.options) {
    options[opt.option_label] = opt.option_text;
    if (opt.is_correct) correctLabel = opt.option_label;
  }
  return {
    id: q.id,
    question_number: q.question_number,
    question_text: q.question_text,
    explanation: q.explanation,
    options,
    correct_label: correctLabel,
  };
}

export function AdminAssessmentsPage() {
  useDocumentTitle('Lesson Assessments');
  const { profile } = useAuth();
  const isSuperAdmin = isSuperAdminRole(profile?.role);

  const [activeTab, setActiveTab] = useState<'builder' | 'analytics'>('builder');
  const [banner, setBanner] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Course / Module / Lesson catalog
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [modules, setModules] = useState<ApiCourseModule[]>([]);
  const [lessons, setLessons] = useState<ApiLesson[]>([]);
  const [students, setStudents] = useState<ApiAdminStudentSummary[]>([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState('');

  // Global settings (Super Admin)
  const [settings, setSettings] = useState<ApiAssessmentSettings | null>(null);
  const [defaultPassPct, setDefaultPassPct] = useState('70');
  const [requiredVideoPct, setRequiredVideoPct] = useState('90');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Active Lesson Assessment Builder state
  const [detail, setDetail] = useState<ApiAdminAssessmentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [assessmentTitle, setAssessmentTitle] = useState('');
  const [assessmentInstructions, setAssessmentInstructions] = useState('');
  const [lessonPassOverride, setLessonPassOverride] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);
  const [isTogglingPublish, setIsTogglingPublish] = useState(false);

  // Question editor state
  const [draft, setDraft] = useState<QuestionDraft>(emptyQuestionDraft(1));
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  // Analytics state
  const [analytics, setAnalytics] = useState<ApiAdminAssessmentAnalytics | null>(
    null,
  );
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [analyticsFilterModule, setAnalyticsFilterModule] = useState('');
  const [analyticsFilterLesson, setAnalyticsFilterLesson] = useState('');
  const [analyticsFilterStudent, setAnalyticsFilterStudent] = useState('');

  const loadCatalog = useCallback(async () => {
    setIsCatalogLoading(true);
    setCatalogError(null);
    try {
      const [courseList, globalSettings, studentList] = await Promise.all([
        adminApi.listCourses(),
        adminApi.getAssessmentSettings(),
        adminApi.listStudents().catch(() => [] as ApiAdminStudentSummary[]),
      ]);
      setCourses(courseList);
      setSettings(globalSettings);
      setDefaultPassPct(String(globalSettings.default_pass_percentage));
      setRequiredVideoPct(
        String(globalSettings.required_video_completion_percent),
      );
      setStudents(studentList);

      const primary = courseList[0];
      if (primary) {
        setSelectedCourseId(primary.id);
        const [courseMods, courseLessons] = await Promise.all([
          adminApi.listCourseModules(primary.id).catch(() => []),
          adminApi.getCourseLessons(primary.id),
        ]);
        setModules(courseMods);
        setLessons(courseLessons);
        if (courseLessons[0]) {
          setSelectedLessonId(courseLessons[0].id);
        }
      }
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Unable to load courses and assessment configuration.',
      );
    } finally {
      setIsCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filteredBuilderLessons = useMemo(() => {
    if (!selectedModuleId) return lessons;
    return lessons.filter((l) => l.module_id === selectedModuleId);
  }, [lessons, selectedModuleId]);

  const loadLessonAssessment = useCallback(async (lessonId: string) => {
    if (!lessonId) {
      setDetail(null);
      return;
    }
    setIsLoadingDetail(true);
    try {
      const res = await adminApi.getLessonAssessment(lessonId);
      setDetail(res);
      setAssessmentTitle(
        res.assessment?.title ?? `${res.lesson.title} — Assessment`,
      );
      setAssessmentInstructions(
        res.assessment?.instructions ??
          'Answer all 10 multiple-choice questions carefully. You must meet the required pass mark to unlock the next lesson.',
      );
      setLessonPassOverride(
        res.assessment?.pass_percentage != null
          ? String(res.assessment.pass_percentage)
          : '',
      );

      // Select first missing slot 1..10 or slot 1
      const usedNumbers = new Set(res.questions.map((q) => q.question_number));
      let nextSlot = 1;
      for (let n = 1; n <= 10; n++) {
        if (!usedNumbers.has(n)) {
          nextSlot = n;
          break;
        }
      }
      const existingAtSlot = res.questions.find(
        (q) => q.question_number === nextSlot,
      );
      setDraft(
        existingAtSlot
          ? questionToDraft(existingAtSlot)
          : emptyQuestionDraft(nextSlot),
      );
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to load lesson assessment.',
      });
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLessonId) {
      void loadLessonAssessment(selectedLessonId);
    }
  }, [selectedLessonId, loadLessonAssessment]);

  const loadAnalytics = useCallback(async () => {
    setIsLoadingAnalytics(true);
    try {
      const data = await adminApi.getAssessmentAnalytics({
        course_id: selectedCourseId || undefined,
        module_id: analyticsFilterModule || undefined,
        lesson_id: analyticsFilterLesson || undefined,
        student_id: analyticsFilterStudent || undefined,
      });
      setAnalytics(data);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to load assessment analytics.',
      });
    } finally {
      setIsLoadingAnalytics(false);
    }
  }, [
    selectedCourseId,
    analyticsFilterModule,
    analyticsFilterLesson,
    analyticsFilterStudent,
  ]);

  useEffect(() => {
    if (activeTab === 'analytics' && selectedCourseId) {
      void loadAnalytics();
    }
  }, [activeTab, selectedCourseId, loadAnalytics]);

  const handleCourseChange = async (courseId: string) => {
    setSelectedCourseId(courseId);
    setSelectedModuleId('');
    setSelectedLessonId('');
    const [courseMods, courseLessons] = await Promise.all([
      adminApi.listCourseModules(courseId).catch(() => []),
      adminApi.getCourseLessons(courseId),
    ]);
    setModules(courseMods);
    setLessons(courseLessons);
    if (courseLessons[0]) {
      setSelectedLessonId(courseLessons[0].id);
    }
  };

  const handleSaveGlobalSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setIsSavingSettings(true);
    setBanner(null);
    try {
      const updated = await adminApi.updateAssessmentSettings({
        default_pass_percentage: Number(defaultPassPct),
        required_video_completion_percent: Number(requiredVideoPct),
      });
      setSettings(updated);
      setBanner({
        tone: 'success',
        text: `Global settings updated: ${updated.default_pass_percentage}% pass mark and ${updated.required_video_completion_percent}% video threshold.`,
      });
      if (selectedLessonId) void loadLessonAssessment(selectedLessonId);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save global assessment settings.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveAssessmentMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedLessonId) return;
    setIsSavingMeta(true);
    setBanner(null);
    try {
      await adminApi.saveLessonAssessment(selectedLessonId, {
        title: assessmentTitle.trim(),
        instructions: assessmentInstructions.trim(),
        pass_percentage: lessonPassOverride.trim()
          ? Number(lessonPassOverride)
          : null,
      });
      setBanner({
        tone: 'success',
        text: 'Assessment title, instructions, and pass mark saved.',
      });
      await loadLessonAssessment(selectedLessonId);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save assessment metadata.',
      });
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedLessonId) return;

    const payload = {
      question_number: draft.question_number,
      question_text: draft.question_text.trim(),
      explanation: draft.explanation.trim(),
      options: OPTION_LABELS.map((label) => ({
        option_label: label,
        option_text: draft.options[label].trim(),
        is_correct: draft.correct_label === label,
      })),
    };

    if (payload.question_text.length < 5) {
      setBanner({
        tone: 'error',
        text: 'Question text must be at least 5 characters.',
      });
      return;
    }
    if (payload.options.some((o) => !o.option_text)) {
      setBanner({
        tone: 'error',
        text: 'All four answer options (A, B, C, and D) must be filled in.',
      });
      return;
    }

    setIsSavingQuestion(true);
    setBanner(null);
    try {
      if (draft.id) {
        await adminApi.updateAssessmentQuestion(draft.id, payload);
        setBanner({
          tone: 'success',
          text: `Updated Question ${draft.question_number}.`,
        });
      } else {
        await adminApi.createAssessmentQuestion(selectedLessonId, payload);
        setBanner({
          tone: 'success',
          text: `Saved Question ${draft.question_number}.`,
        });
      }
      await loadLessonAssessment(selectedLessonId);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to save question.',
      });
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string, qNum: number) => {
    if (!selectedLessonId) return;
    if (!window.confirm(`Delete Question ${qNum}? The assessment will be unpublished until all 10 questions are present.`)) {
      return;
    }
    setDeletingQuestionId(questionId);
    setBanner(null);
    try {
      await adminApi.deleteAssessmentQuestion(questionId);
      setBanner({
        tone: 'info',
        text: `Deleted Question ${qNum}. Assessment has been moved to draft until 10 valid questions exist.`,
      });
      await loadLessonAssessment(selectedLessonId);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to delete question.',
      });
    } finally {
      setDeletingQuestionId(null);
    }
  };

  const handleTogglePublish = async () => {
    if (!selectedLessonId || !detail) return;
    const nextPublished = !detail.assessment?.published;
    setIsTogglingPublish(true);
    setBanner(null);
    try {
      await adminApi.setAssessmentPublished(selectedLessonId, nextPublished);
      setBanner({
        tone: 'success',
        text: nextPublished
          ? 'Lesson assessment published! Students can now take it after watching the lesson video.'
          : 'Lesson assessment unpublished (draft mode).',
      });
      await loadLessonAssessment(selectedLessonId);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to update assessment publish status.',
      });
    } finally {
      setIsTogglingPublish(false);
    }
  };

  const questionByNumber = useMemo(() => {
    const map = new Map<number, ApiAdminQuestionWithOptions>();
    for (const q of detail?.questions ?? []) {
      map.set(q.question_number, q);
    }
    return map;
  }, [detail]);

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Curriculum Assessments"
        title="Lesson Assessments"
        description="Build compulsory 10-question multiple-choice assessments for every lesson, configure pass marks, and review student performance analytics."
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={activeTab === 'builder' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('builder')}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Question Builder
            </Button>
            <Button
              type="button"
              variant={activeTab === 'analytics' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('analytics')}
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              Analytics
            </Button>
          </div>
        }
      />

      {banner && <StatusAlert tone={banner.tone} message={banner.text} />}

      {isCatalogLoading ? (
        <LoadingPanel message="Loading course lessons and assessment settings..." />
      ) : catalogError ? (
        <ErrorState
          title="Unable to load assessments"
          message={catalogError}
          onRetry={() => void loadCatalog()}
        />
      ) : activeTab === 'builder' ? (
        <div className="space-y-6">
          {/* Super Admin Global Assessment Settings */}
          {isSuperAdmin && settings && (
            <Card padding="md" className="space-y-4 border-[#BFDBFE]/80">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
                  aria-hidden="true"
                >
                  <Settings className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[#10243A]">
                    Global Assessment Rules (Super Admin)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Configure default pass mark (default 70%) and required video completion threshold (default 90%)
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleSaveGlobalSettings(e)}
                className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end"
              >
                <Input
                  label="Default pass mark (%)"
                  type="number"
                  min={1}
                  max={100}
                  value={defaultPassPct}
                  onChange={(e) => setDefaultPassPct(e.target.value)}
                  required
                />
                <Input
                  label="Required video watch (%)"
                  type="number"
                  min={1}
                  max={100}
                  value={requiredVideoPct}
                  onChange={(e) => setRequiredVideoPct(e.target.value)}
                  required
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={isSavingSettings}
                  className="w-full sm:w-auto"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Save Rules
                </Button>
              </form>
            </Card>
          )}

          {/* Course -> Module -> Lesson Selector */}
          <Card padding="md">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="assess-course-select"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]"
                >
                  Course
                </label>
                <select
                  id="assess-course-select"
                  value={selectedCourseId}
                  onChange={(e) => void handleCourseChange(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="assess-module-select"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]"
                >
                  Module
                </label>
                <select
                  id="assess-module-select"
                  value={selectedModuleId}
                  onChange={(e) => {
                    const modId = e.target.value;
                    setSelectedModuleId(modId);
                    const nextLessons = modId
                      ? lessons.filter((l) => l.module_id === modId)
                      : lessons;
                    setSelectedLessonId(nextLessons[0]?.id ?? '');
                  }}
                  className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
                >
                  <option value="">All Modules</option>
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.sequence_number}. {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="assess-lesson-select"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]"
                >
                  Lesson
                </label>
                <select
                  id="assess-lesson-select"
                  value={selectedLessonId}
                  onChange={(e) => setSelectedLessonId(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
                >
                  {filteredBuilderLessons.length === 0 ? (
                    <option value="">No lessons in selection</option>
                  ) : (
                    filteredBuilderLessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        Lesson {l.sequence_number}: {l.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </Card>

          {!selectedLessonId ? (
            <EmptyState
              title="Select a lesson to manage its assessment"
              description="Add lessons under Course & Lessons first, then configure their 10 compulsory multiple-choice questions here."
            />
          ) : isLoadingDetail ? (
            <LoadingPanel message="Loading lesson assessment questions..." />
          ) : detail ? (
            <>
              {/* Assessment Status, Metadata & Publish Controls */}
              <Card padding="md" className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={detail.assessment?.published ? 'success' : 'amber'}
                      >
                        {detail.assessment?.published ? 'Published' : 'Draft'}
                      </Badge>
                      <Badge
                        tone={
                          detail.validation.is_valid_to_publish
                            ? 'success'
                            : 'neutral'
                        }
                      >
                        {detail.validation.valid_question_count} /{' '}
                        {detail.validation.required_question_count} Valid Questions
                      </Badge>
                      <Badge tone="primary">
                        Pass Mark: {detail.effective_pass_percentage}%
                      </Badge>
                    </div>
                    <h2 className="text-base font-semibold text-[#10243A]">
                      Lesson {detail.lesson.sequence_number}: {detail.lesson.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={detail.questions.length === 0}
                      onClick={() => setShowPreviewModal(true)}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      Preview ({detail.questions.length}/10)
                    </Button>
                    <Button
                      type="button"
                      variant={detail.assessment?.published ? 'outline' : 'primary'}
                      size="sm"
                      isLoading={isTogglingPublish}
                      disabled={
                        !detail.assessment?.published &&
                        !detail.validation.is_valid_to_publish
                      }
                      onClick={() => void handleTogglePublish()}
                    >
                      {detail.assessment?.published
                        ? 'Unpublish'
                        : 'Publish Assessment'}
                    </Button>
                  </div>
                </div>

                {!detail.validation.is_valid_to_publish && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      Publishing requires all <strong>10 valid questions</strong>,
                      each with 4 options (A–D) and exactly 1 correct answer.{' '}
                      {detail.validation.issues[0]}
                    </p>
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleSaveAssessmentMeta(e)}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-12 border-t border-[#E2E8F0] pt-4"
                >
                  <div className="sm:col-span-5">
                    <Input
                      label="Assessment title"
                      value={assessmentTitle}
                      onChange={(e) => setAssessmentTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <Input
                      label="Instructions"
                      value={assessmentInstructions}
                      onChange={(e) => setAssessmentInstructions(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-3 flex flex-col justify-end gap-2">
                    <Input
                      label="Lesson pass % (optional)"
                      type="number"
                      min={1}
                      max={100}
                      placeholder={`Default (${settings?.default_pass_percentage ?? 70}%)`}
                      value={lessonPassOverride}
                      onChange={(e) => setLessonPassOverride(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-12 flex justify-end">
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      isLoading={isSavingMeta}
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Assessment Info
                    </Button>
                  </div>
                </form>
              </Card>

              {/* 10 Question Slots + Editor */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
                {/* Slot Selector (1-10) */}
                <Card padding="md" className="lg:col-span-4 space-y-3">
                  <h3 className="text-sm font-semibold text-[#10243A]">
                    10 Required Questions
                  </h3>
                  <div className="space-y-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                      const existing = questionByNumber.get(num);
                      const isActive = draft.question_number === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() =>
                            setDraft(
                              existing
                                ? questionToDraft(existing)
                                : emptyQuestionDraft(num),
                            )
                          }
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors',
                            isActive
                              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#10243A]'
                              : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]',
                          )}
                        >
                          <span className="truncate font-medium">
                            Q{num}.{' '}
                            {existing
                              ? existing.question_text
                              : 'Click to add question'}
                          </span>
                          {existing ? (
                            <CheckCircle2
                              className="h-4 w-4 text-[#16A34A] shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Plus
                              className="h-4 w-4 text-[#94A3B8] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </Card>

                {/* Question Editor Form */}
                <Card padding="lg" className="lg:col-span-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#10243A]">
                      {draft.id
                        ? `Edit Question ${draft.question_number}`
                        : `Create Question ${draft.question_number}`}
                    </h3>
                    {draft.id && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        isLoading={deletingQuestionId === draft.id}
                        onClick={() =>
                          void handleDeleteQuestion(
                            draft.id!,
                            draft.question_number,
                          )
                        }
                        className="text-red-600 hover:bg-red-50 hover:border-red-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Question
                      </Button>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => void handleSaveQuestion(e)}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="question-text-input"
                        className="block text-sm font-medium text-[#0F172A]"
                      >
                        Question Text
                      </label>
                      <textarea
                        id="question-text-input"
                        rows={3}
                        required
                        value={draft.question_text}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            question_text: e.target.value,
                          }))
                        }
                        placeholder="Enter a clear Forex trading multiple-choice question..."
                        className="w-full rounded-lg border border-[#E2E8F0] px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                      />
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-sm font-medium text-[#0F172A]">
                        Answer Options (select the single correct answer)
                      </p>
                      {OPTION_LABELS.map((label) => (
                        <div
                          key={label}
                          className={cn(
                            'flex items-center gap-2.5 rounded-xl border p-2.5',
                            draft.correct_label === label
                              ? 'border-[#16A34A] bg-green-50/40'
                              : 'border-[#E2E8F0] bg-white',
                          )}
                        >
                          <input
                            type="radio"
                            name="correctOption"
                            id={`correct-opt-${label}`}
                            checked={draft.correct_label === label}
                            onChange={() =>
                              setDraft((prev) => ({
                                ...prev,
                                correct_label: label,
                              }))
                            }
                            aria-label={`Mark option ${label} as correct`}
                            className="h-4 w-4 text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-xs font-bold text-[#1E40AF]">
                            {label}
                          </span>
                          <input
                            type="text"
                            required
                            value={draft.options[label]}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                options: {
                                  ...prev.options,
                                  [label]: e.target.value,
                                },
                              }))
                            }
                            placeholder={`Option ${label} text...`}
                            className="min-h-[38px] flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="question-explanation-input"
                        className="block text-sm font-medium text-[#0F172A]"
                      >
                        Answer Explanation (shown to students after submission)
                      </label>
                      <textarea
                        id="question-explanation-input"
                        rows={2}
                        value={draft.explanation}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            explanation: e.target.value,
                          }))
                        }
                        placeholder="Explain why the correct answer is right..."
                        className="w-full rounded-lg border border-[#E2E8F0] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        type="submit"
                        variant="primary"
                        size="md"
                        isLoading={isSavingQuestion}
                      >
                        <Save className="h-4 w-4" aria-hidden="true" />
                        {draft.id
                          ? `Update Question ${draft.question_number}`
                          : `Save Question ${draft.question_number}`}
                      </Button>
                    </div>
                  </form>
                </Card>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        /* STUDENT ASSESSMENT ANALYTICS TAB */
        <div className="space-y-6">
          <Card padding="md">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <select
                aria-label="Filter analytics by course"
                value={selectedCourseId}
                onChange={(e) => void handleCourseChange(e.target.value)}
                className="min-h-[42px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter analytics by module"
                value={analyticsFilterModule}
                onChange={(e) => setAnalyticsFilterModule(e.target.value)}
                className="min-h-[42px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
              >
                <option value="">All Modules</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.sequence_number}. {m.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter analytics by lesson"
                value={analyticsFilterLesson}
                onChange={(e) => setAnalyticsFilterLesson(e.target.value)}
                className="min-h-[42px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
              >
                <option value="">All Lessons</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    Lesson {l.sequence_number}: {l.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter analytics by student"
                value={analyticsFilterStudent}
                onChange={(e) => setAnalyticsFilterStudent(e.target.value)}
                className="min-h-[42px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A]"
              >
                <option value="">All Students</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || s.email}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {isLoadingAnalytics ? (
            <LoadingPanel message="Loading real student assessment analytics..." />
          ) : analytics ? (
            <>
              {/* Analytics KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: 'Total Attempts',
                    value: String(analytics.summary.total_attempts),
                  },
                  {
                    label: 'Overall Pass Rate',
                    value: `${analytics.summary.overall_pass_rate}%`,
                  },
                  {
                    label: 'Average Score',
                    value: `${analytics.summary.average_score}%`,
                  },
                  {
                    label: 'Passed / Failed',
                    value: `${analytics.summary.passed_attempts} / ${analytics.summary.failed_attempts}`,
                  },
                ].map((stat) => (
                  <Card key={stat.label} padding="md">
                    <p className="text-xs font-medium text-[#64748B]">
                      {stat.label}
                    </p>
                    <p className="mt-1.5 text-2xl font-bold text-[#10243A] tabular-nums">
                      {stat.value}
                    </p>
                  </Card>
                ))}
              </div>

              {/* Student Assessment Results Table */}
              <Card padding="none" className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-4 sm:px-6">
                  <div>
                    <h2 className="text-base font-semibold text-[#10243A]">
                      Student Assessment Performance
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Attempts, latest score, highest score, and pass status
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadAnalytics()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Refresh
                  </Button>
                </div>

                {analytics.student_performance.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No assessment attempts recorded yet"
                      description="Student scores and analytics will appear here once learners submit lesson assessments."
                    />
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full min-w-[760px] text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                            <th className="px-6 py-3">Student</th>
                            <th className="px-4 py-3">Lesson</th>
                            <th className="px-4 py-3">Attempts</th>
                            <th className="px-4 py-3">Latest</th>
                            <th className="px-4 py-3">Highest</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-6 py-3 text-right">Last Attempt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {analytics.student_performance.map((row) => (
                            <tr
                              key={`${row.student_id}-${row.lesson_id}`}
                              className="hover:bg-[#F8FAFC]/70"
                            >
                              <td className="px-6 py-3.5">
                                <p className="font-medium text-[#0F172A]">
                                  {row.student_name}
                                </p>
                                <p className="text-xs text-[#64748B]">
                                  {row.student_email}
                                </p>
                              </td>
                              <td className="px-4 py-3.5 text-[#0F172A]">
                                {row.lesson_title}
                              </td>
                              <td className="px-4 py-3.5 tabular-nums text-[#64748B]">
                                {row.attempts_count}
                              </td>
                              <td className="px-4 py-3.5 tabular-nums font-medium text-[#0F172A]">
                                {Math.round(row.latest_score)}%
                              </td>
                              <td className="px-4 py-3.5 tabular-nums font-semibold text-[#1E40AF]">
                                {Math.round(row.highest_score)}%
                              </td>
                              <td className="px-4 py-3.5">
                                <Badge tone={row.passed ? 'success' : 'danger'}>
                                  {row.passed ? 'Passed' : 'Failed'}
                                </Badge>
                              </td>
                              <td className="px-6 py-3.5 text-right text-xs text-[#64748B] whitespace-nowrap">
                                {formatDate(row.last_attempt_at)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="divide-y divide-[#E2E8F0] md:hidden">
                      {analytics.student_performance.map((row) => (
                        <div
                          key={`${row.student_id}-${row.lesson_id}`}
                          className="p-4 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[#0F172A]">
                                {row.student_name}
                              </p>
                              <p className="text-[#64748B]">{row.lesson_title}</p>
                            </div>
                            <Badge tone={row.passed ? 'success' : 'danger'}>
                              {row.passed ? 'Passed' : 'Failed'}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#64748B]">
                            <span>Attempts: {row.attempts_count}</span>
                            <span>Latest: {Math.round(row.latest_score)}%</span>
                            <span>Highest: {Math.round(row.highest_score)}%</span>
                            <span>{formatDate(row.last_attempt_at)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Card>

              {/* Lesson-Level & Difficult Question Insights */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card padding="md" className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#10243A]">
                    Lesson-Level Pass Rates
                  </h3>
                  {analytics.lesson_analytics.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      No lesson analytics data yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {analytics.lesson_analytics.map((la) => (
                        <div key={la.lesson_id} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#0F172A] truncate">
                              Lesson {la.sequence_number}: {la.lesson_title}
                            </span>
                            <span className="shrink-0 text-[#64748B] tabular-nums">
                              {la.pass_rate}% pass · avg {la.average_score}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF6FF]">
                            <div
                              className="h-full rounded-full bg-[#2563EB]"
                              style={{ width: `${la.pass_rate}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card padding="md" className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#10243A]">
                    Most Difficult Questions
                  </h3>
                  {analytics.difficult_questions.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      Question difficulty insights will appear after students submit attempts.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics.difficult_questions.slice(0, 6).map((dq) => (
                        <div
                          key={dq.question_id}
                          className="rounded-lg border border-[#E2E8F0] p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#10243A] truncate">
                              {dq.lesson_title} · Q{dq.question_number}
                            </span>
                            <Badge
                              tone={dq.accuracy_rate < 60 ? 'danger' : 'amber'}
                            >
                              {dq.accuracy_rate}% correct
                            </Badge>
                          </div>
                          <p className="text-[#475569] line-clamp-2">
                            {dq.question_text}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {dq.correct_count} of {dq.total_answers} answers correct
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Admin Complete Assessment Preview Modal */}
      {showPreviewModal && detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-preview-assessment-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPreviewModal(false);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="admin-preview-assessment-title"
                  className="text-lg font-semibold text-[#10243A]"
                >
                  Assessment Preview — {detail.lesson.title}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Pass mark: {detail.effective_pass_percentage}% ·{' '}
                  {detail.questions.length} of 10 questions configured
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setShowPreviewModal(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="space-y-4">
              {detail.questions.map((q) => (
                <li
                  key={q.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5 text-xs sm:text-sm"
                >
                  <p className="font-semibold text-[#10243A]">
                    Q{q.question_number}. {q.question_text}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((opt) => (
                      <div
                        key={opt.id}
                        className={cn(
                          'rounded-lg border px-3 py-2 text-xs',
                          opt.is_correct
                            ? 'border-green-300 bg-green-50 font-semibold text-[#16A34A]'
                            : 'border-[#E2E8F0] bg-white text-[#475569]',
                        )}
                      >
                        {opt.option_label}. {opt.option_text}
                        {opt.is_correct ? ' (Correct)' : ''}
                      </div>
                    ))}
                  </div>
                  {q.explanation && (
                    <p className="text-xs text-[#64748B]">
                      <strong>Explanation:</strong> {q.explanation}
                    </p>
                  )}
                </li>
              ))}
            </ol>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPreviewModal(false)}
              >
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
