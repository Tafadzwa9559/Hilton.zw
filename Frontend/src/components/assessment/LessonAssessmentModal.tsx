import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { ProgressBar } from '../ui/ProgressBar';
import { StatusAlert } from '../common/StateBanner';
import { assessmentApi } from '../../services/api';
import type {
  ApiAssessmentResult,
  ApiStartedAssessmentAttempt,
} from '../../types/api';
import { cn } from '../../utils/cn';

export interface LessonAssessmentModalProps {
  open: boolean;
  attempt: ApiStartedAssessmentAttempt | null;
  initialResult?: ApiAssessmentResult | null;
  onClose: () => void;
  onSubmitted: (result: ApiAssessmentResult) => void;
  onRetry: () => Promise<void> | void;
  onContinueNextLesson?: () => void;
  hasNextLesson?: boolean;
}

export function LessonAssessmentModal({
  open,
  attempt,
  initialResult = null,
  onClose,
  onSubmitted,
  onRetry,
  onContinueNextLesson,
  hasNextLesson = false,
}: LessonAssessmentModalProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>(
    {},
  );
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiAssessmentResult | null>(
    initialResult,
  );

  // Sync result when opening a past review directly
  const activeResult = result ?? initialResult;

  const questions = attempt?.questions ?? [];
  const totalQuestions = attempt?.total_questions ?? questions.length;
  const currentQuestion = questions[currentIndex] ?? null;

  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(selectedAnswers[q.id])).length,
    [questions, selectedAnswers],
  );
  const allAnswered =
    totalQuestions > 0 && answeredCount === totalQuestions;
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);

  if (!open) return null;

  const handleSelectOption = (questionId: string, optionId: string) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionId }));
    if (submitError) setSubmitError(null);
  };

  const handleConfirmSubmit = async () => {
    if (!attempt || !allAnswered) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const payload = attempt.questions.map((q) => ({
        question_id: q.id,
        selected_option_id: selectedAnswers[q.id],
      }));
      const graded = await assessmentApi.submitAttempt(
        attempt.attempt_id,
        payload,
      );
      setShowConfirmModal(false);
      setResult(graded);
      onSubmitted(graded);
    } catch (err) {
      setShowConfirmModal(false);
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your assessment right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryClick = async () => {
    setIsRetrying(true);
    setSubmitError(null);
    try {
      setResult(null);
      setSelectedAnswers({});
      setCurrentIndex(0);
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-2.5 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lesson-assessment-modal-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-4 sm:px-6">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]"
              aria-hidden="true"
            >
              <ClipboardCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                {activeResult
                  ? `Assessment Results · Attempt #${activeResult.attempt_number}`
                  : `Lesson Assessment · Attempt #${attempt?.attempt_number ?? 1}`}
              </p>
              <h2
                id="lesson-assessment-modal-title"
                className="text-base sm:text-lg font-semibold text-[#10243A] break-words"
              >
                {activeResult?.lesson_title ?? attempt?.lesson_title ?? 'Lesson Assessment'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close assessment"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-white hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {submitError && <StatusAlert tone="error" message={submitError} />}

          {/* RESULTS VIEW */}
          {activeResult ? (
            <div className="space-y-6">
              {/* Outcome Banner */}
              <div
                className={cn(
                  'rounded-2xl border p-5 space-y-4',
                  activeResult.passed
                    ? 'border-green-200 bg-green-50/70'
                    : 'border-red-200 bg-red-50/60',
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    {activeResult.passed ? (
                      <CheckCircle2
                        className="h-7 w-7 text-[#16A34A] shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="h-7 w-7 text-red-600 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <h3 className="text-lg font-bold text-[#10243A]">
                        {activeResult.passed
                          ? 'Congratulations! Assessment Passed'
                          : 'Assessment Not Passed Yet'}
                      </h3>
                      <p className="mt-0.5 text-sm text-[#64748B]">
                        {activeResult.passed
                          ? activeResult.course_completion?.course_completed
                            ? 'You have passed the final assessment and completed the entire Forex course!'
                            : 'Great work! Your lesson is complete and the next lesson is now unlocked.'
                          : `You scored ${Math.round(activeResult.score_percentage)}%. A minimum of ${activeResult.required_pass_percentage}% is required to unlock the next lesson. Review the explanations below and try again.`}
                      </p>
                    </div>
                  </div>
                  <Badge tone={activeResult.passed ? 'success' : 'danger'}>
                    {activeResult.passed ? 'PASSED' : 'FAILED'}
                  </Badge>
                </div>

                {/* Score Metrics */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    {
                      label: 'Score',
                      value: `${Math.round(activeResult.score_percentage)}%`,
                      sub: `Pass mark: ${activeResult.required_pass_percentage}%`,
                    },
                    {
                      label: 'Total Questions',
                      value: String(activeResult.total_questions),
                      sub: 'Multiple choice',
                    },
                    {
                      label: 'Correct',
                      value: String(activeResult.correct_answers),
                      sub: 'Answered correctly',
                    },
                    {
                      label: 'Incorrect',
                      value: String(activeResult.incorrect_answers),
                      sub: 'Review below',
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-3 text-center"
                    >
                      <p className="text-[11px] font-medium text-[#64748B]">
                        {item.label}
                      </p>
                      <p className="mt-1 text-xl font-bold text-[#10243A] tabular-nums">
                        {item.value}
                      </p>
                      <p className="text-[10px] text-[#64748B]">{item.sub}</p>
                    </div>
                  ))}
                </div>

                {/* Certificate Callout when Final Course Lesson Passed */}
                {activeResult.course_completion?.certificate && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-white p-3.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Award
                        className="h-5 w-5 text-[#2563EB] shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 text-xs">
                        <p className="font-semibold text-[#10243A]">
                          Course Completion Certificate Issued!
                        </p>
                        <p className="font-mono text-[#1E40AF]">
                          ID:{' '}
                          {
                            activeResult.course_completion.certificate
                              .certificate_code
                          }
                        </p>
                      </div>
                    </div>
                    <Link
                      to="/certificates"
                      onClick={onClose}
                      className="inline-flex min-h-[36px] items-center rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
                    >
                      View Certificate
                    </Link>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {activeResult.passed && hasNextLesson && onContinueNextLesson && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onClose();
                        onContinueNextLesson();
                      }}
                    >
                      Continue to Next Lesson
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}

                  {!activeResult.passed && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      isLoading={isRetrying}
                      onClick={() => void handleRetryClick()}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Retry Assessment
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onClose}
                  >
                    Return to Lesson
                  </Button>
                </div>
              </div>

              {/* Per-Question Detailed Review */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#10243A]">
                  Question-by-Question Review &amp; Explanations
                </h3>
                <ol className="space-y-3">
                  {activeResult.results.map((item) => (
                    <li
                      key={item.question_id}
                      className={cn(
                        'rounded-xl border p-4 space-y-2.5 text-xs sm:text-sm',
                        item.is_correct
                          ? 'border-green-200 bg-white'
                          : 'border-red-200 bg-red-50/20',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-[#10243A]">
                          Q{item.question_number}. {item.question_text}
                        </p>
                        <Badge tone={item.is_correct ? 'success' : 'danger'}>
                          {item.is_correct ? 'Correct' : 'Incorrect'}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                        <div
                          className={cn(
                            'rounded-lg border p-2.5',
                            item.is_correct
                              ? 'border-green-200 bg-green-50/60'
                              : 'border-red-200 bg-red-50/70',
                          )}
                        >
                          <p className="font-medium text-[#64748B]">
                            Your Answer
                          </p>
                          <p className="mt-0.5 font-semibold text-[#0F172A]">
                            {item.selected_option_label}.{' '}
                            {item.selected_option_text}
                          </p>
                        </div>

                        <div className="rounded-lg border border-green-200 bg-green-50/60 p-2.5">
                          <p className="font-medium text-[#64748B]">
                            Correct Answer
                          </p>
                          <p className="mt-0.5 font-semibold text-[#16A34A]">
                            {item.correct_option_label}.{' '}
                            {item.correct_option_text}
                          </p>
                        </div>
                      </div>

                      {item.explanation && (
                        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs text-[#475569]">
                          <span className="font-semibold text-[#10243A]">
                            Explanation:{' '}
                          </span>
                          {item.explanation}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : attempt && currentQuestion ? (
            /* ACTIVE ASSESSMENT TAKING VIEW */
            <div className="space-y-5">
              {/* Instructions & Pass Mark */}
              <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/60 p-3.5 text-xs text-[#1E40AF] flex flex-wrap items-center justify-between gap-2">
                <p className="leading-relaxed">{attempt.instructions}</p>
                <Badge tone="primary">
                  Pass Mark: {attempt.required_pass_percentage}%
                </Badge>
              </div>

              {/* Progress Bar & Question Navigator Indicators */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
                  <span className="text-[#10243A] font-semibold">
                    Question {currentQuestion.question_number} of {totalQuestions}
                  </span>
                  <span>
                    {answeredCount} of {totalQuestions} answered
                  </span>
                </div>

                <ProgressBar
                  value={Math.round((answeredCount / Math.max(1, totalQuestions)) * 100)}
                  size="sm"
                  showPercentage={false}
                />

                <div
                  className="flex flex-wrap gap-1.5"
                  role="navigation"
                  aria-label="Assessment question selector"
                >
                  {questions.map((q, idx) => {
                    const isAnswered = Boolean(selectedAnswers[q.id]);
                    const isCurrent = idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        aria-label={`Question ${q.question_number}${isAnswered ? ' (answered)' : ' (unanswered)'}`}
                        className={cn(
                          'inline-flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-semibold transition-colors',
                          isCurrent
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : isAnswered
                              ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF] hover:bg-[#DBEAFE]'
                              : 'border-[#E2E8F0] bg-white text-[#64748B] hover:bg-[#F8FAFC]',
                        )}
                      >
                        {q.question_number}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Question Card */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-6 space-y-4">
                <h3 className="text-base sm:text-lg font-semibold leading-snug text-[#10243A]">
                  {currentQuestion.question_number}. {currentQuestion.question_text}
                </h3>

                <div className="space-y-2.5" role="radiogroup" aria-label={`Options for question ${currentQuestion.question_number}`}>
                  {currentQuestion.options.map((opt) => {
                    const isSelected =
                      selectedAnswers[currentQuestion.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() =>
                          handleSelectOption(currentQuestion.id, opt.id)
                        }
                        className={cn(
                          'flex w-full min-h-[52px] items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors',
                          isSelected
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#10243A] ring-1 ring-[#2563EB]'
                            : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#BFDBFE] hover:bg-[#F8FAFC]',
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                            isSelected
                              ? 'border-[#2563EB] bg-[#2563EB] text-white'
                              : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B]',
                          )}
                        >
                          {opt.option_label}
                        </span>
                        <span className="flex-1 leading-snug">
                          {opt.option_text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!allAnswered && (
                <p className="flex items-center gap-1.5 text-xs text-[#64748B]">
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                  Answer all {totalQuestions} questions ({unansweredCount} remaining) before submitting.
                </p>
              )}
            </div>
          ) : null}
        </div>

        {/* Bottom Navigation Footer (Active Taking Mode Only) */}
        {!activeResult && attempt && (
          <div className="flex flex-col gap-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="w-full sm:w-auto"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {currentIndex < totalQuestions - 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1))
                  }
                  className="w-full sm:w-auto"
                >
                  Next Question
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : null}

              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!allAnswered || isSubmitting}
                onClick={() => setShowConfirmModal(true)}
                className="w-full sm:w-auto"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Submit Assessment
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog Before Final Submission */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-[#0F172A]/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-assessment-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl space-y-4">
            <h3
              id="confirm-submit-assessment-title"
              className="text-lg font-semibold text-[#10243A]"
            >
              Submit Your Assessment?
            </h3>
            <p className="text-sm leading-relaxed text-[#64748B]">
              You have answered all {totalQuestions} questions. Once submitted,
              your answers will be marked immediately and cannot be edited for
              this attempt.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={() => setShowConfirmModal(false)}
              >
                Review Answers
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={isSubmitting}
                onClick={() => void handleConfirmSubmit()}
              >
                Confirm &amp; Submit
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
