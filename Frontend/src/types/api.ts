export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_PENDING_APPROVAL'
  | 'ACCOUNT_REJECTED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_DELETED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LESSON_LOCKED'
  | 'ENROLLMENT_REQUIRED'
  | 'PROGRESS_THRESHOLD_NOT_MET'
  | 'ASSESSMENT_REQUIRED'
  | 'ASSESSMENT_NOT_READY'
  | 'ATTEMPT_ALREADY_SUBMITTED'
  | 'INVALID_SESSION'
  | 'INVALID_WEBHOOK_SECRET'
  | 'CONFIGURATION_ERROR'
  | 'MUX_CONFIG_ERROR'
  | 'MUX_AUTH_ERROR'
  | 'MUX_UPLOAD_ERROR'
  | 'MUX_API_ERROR'
  | 'MUX_SIGNING_ERROR'
  | 'DATABASE_ERROR'
  | 'EXTERNAL_SERVICE_ERROR'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR';

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  error: {
    code: ApiErrorCode;
    request_id?: string;
    details?: unknown;
  };
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export type ApiUserRole = 'student' | 'admin' | 'super_admin';

export type ApiAccountStatus =
  | 'pending_verification'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'suspended'
  | 'deleted';

export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isSuperAdminRole(role: string | null | undefined): boolean {
  return role === 'super_admin';
}

export function normalizeUserRole(role: unknown): ApiUserRole {
  if (role === 'super_admin') return 'super_admin';
  if (role === 'admin') return 'admin';
  return 'student';
}

export interface ApiProfile {
  id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: ApiUserRole;
  account_status?: ApiAccountStatus;
  email_verified?: boolean;
  email_verified_at?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  status_updated_at?: string | null;
  status_reason?: string | null;
  deleted_at?: string | null;
  deleted_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type ApiCertificateStatus = 'active' | 'revoked';

export interface ApiCertificate {
  id: string;
  certificate_code: string;
  student_id: string;
  course_id: string;
  enrollment_id: string | null;
  student_full_name: string;
  course_title: string;
  completed_at: string;
  issued_at: string;
  issuing_authority: string;
  status: ApiCertificateStatus;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation_reason: string | null;
  pdf_storage_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiCertificateVerification {
  valid: boolean;
  status: 'active' | 'revoked' | 'not_found';
  certificate_code: string;
  recipient_display_name?: string;
  course_title?: string;
  completed_at?: string;
  issued_at?: string;
  issuing_authority?: string;
  revoked_at?: string | null;
}

export interface ApiStudentDeletionLog {
  id: string;
  deleted_user_id: string;
  deleted_user_email: string;
  deleted_user_name: string;
  deleted_user_role: string;
  deletion_mode: 'soft' | 'permanent';
  actor_user_id: string;
  actor_name?: string;
  actor_email?: string;
  reason: string | null;
  created_at: string;
}

export interface ApiDeleteStudentResult {
  deleted_user_id: string;
  deletion_mode: 'soft' | 'permanent';
  sessions_revoked: boolean;
  audit_log: ApiStudentDeletionLog;
}

export interface ApiAccountApprovalLog {
  id: string;
  target_user_id: string;
  actor_user_id: string;
  actor_name?: string;
  actor_email?: string;
  previous_status: ApiAccountStatus;
  new_status: ApiAccountStatus;
  reason: string | null;
  created_at: string;
}

export interface ApiAccountStatusCounts {
  all: number;
  pending_verification: number;
  pending_approval: number;
  approved: number;
  rejected: number;
  suspended: number;
  deleted?: number;
}

export interface ApiAdminAccount extends ApiProfile {
  account_status: ApiAccountStatus;
  email_verified: boolean;
}

export interface ApiAdminAccountsResponse {
  accounts: ApiAdminAccount[];
  counts: ApiAccountStatusCounts;
}

export interface ApiAdminAccountDetail {
  account: ApiAdminAccount;
  approval_logs: ApiAccountApprovalLog[];
}

export interface ApiAccountActionResponse {
  account: ApiAdminAccount;
  log: ApiAccountApprovalLog;
}

export interface ApiPublicCourseOutlineItem {
  id: string;
  title: string;
  sequence_number: number;
  duration_seconds: number;
}

export interface ApiPublicCourse {
  id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  lesson_count: number;
  lessons: ApiPublicCourseOutlineItem[];
}

export interface ApiCourse {
  id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiCourseModule {
  id: string;
  course_id: string;
  title: string;
  description: string;
  sequence_number: number;
  created_at: string;
  updated_at: string;
}

export type ApiVideoProcessingStatus =
  | 'none'
  | 'waiting_upload'
  | 'uploading'
  | 'processing'
  | 'ready'
  | 'errored';

export interface ApiLesson {
  id: string;
  course_id: string;
  module_id: string | null;
  title: string;
  description: string;
  video_id: string | null;
  mux_upload_id: string | null;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  video_status: ApiVideoProcessingStatus;
  video_error_message: string | null;
  video_aspect_ratio: string | null;
  duration_seconds: number;
  sequence_number: number;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export type ApiLessonAccessState = 'completed' | 'unlocked' | 'locked';

export interface ApiStudentLesson {
  id: string;
  course_id: string;
  module_id?: string | null;
  title: string;
  description: string | null;
  duration_seconds: number;
  sequence_number: number;
  video_status?: ApiVideoProcessingStatus;
  status: ApiLessonAccessState;
  progress_percentage: number;
  watched_seconds: number;
  last_position_seconds?: number;
  video_completed?: boolean;
  assessment_passed?: boolean;
  completed: boolean;
  completed_at: string | null;
}

export interface ApiLessonDetail {
  id: string;
  course_id: string;
  module_id?: string | null;
  title: string;
  description: string;
  duration_seconds: number;
  sequence_number: number;
  video_status: ApiVideoProcessingStatus;
  has_video: boolean;
  status: ApiLessonAccessState;
  progress: {
    progress_percentage: number;
    watched_seconds: number;
    last_position_seconds: number;
    video_completed?: boolean;
    assessment_passed?: boolean;
    completed: boolean;
    last_watched_at: string | null;
    completed_at: string | null;
  };
}

export interface ApiAuthorizedPlayback {
  provider: 'mux';
  playback_id: string;
  signed: true;
  playback_token: string;
  thumbnail_token: string;
  storyboard_token: string;
  hls_url: string;
  thumbnail_url: string;
  aspect_ratio: string | null;
  expires_at: string;
  refresh_after_seconds: number;
}

export interface ApiLessonPlaybackResponse {
  lesson_id: string;
  course_id: string;
  duration_seconds: number;
  last_position_seconds: number;
  playback: ApiAuthorizedPlayback;
}

export interface ApiAdminLessonPreviewResponse {
  lesson: ApiLesson;
  playback: ApiAuthorizedPlayback | null;
}

export type ApiEnrollmentStatus = 'active' | 'completed' | 'suspended';

export interface ApiEnrollment {
  id: string;
  student_id: string;
  course_id: string;
  status: ApiEnrollmentStatus;
  enrolled_at: string;
  completed_at: string | null;
}

export interface ApiCourseProgressSummary {
  course_id: string;
  enrollment_status: ApiEnrollmentStatus | null;
  total_lessons: number;
  completed_lessons: number;
  progress_percentage: number;
  next_lesson_id: string | null;
  course_completed: boolean;
  completed_at: string | null;
}

export interface ApiStartSessionResponse {
  session_id: string;
  session_token: string;
  lesson_id: string;
  duration_seconds: number;
  watched_seconds: number;
  last_position_seconds: number;
  progress_percentage: number;
  required_completion_percentage: number;
}

export interface ApiHeartbeatResponse {
  session_id: string;
  lesson_id: string;
  credited_seconds: number;
  watched_seconds: number;
  last_position_seconds: number;
  duration_seconds: number;
  progress_percentage: number;
  eligible_for_completion: boolean;
  required_completion_percentage: number;
}

export type ApiTelegramInvitationStatus =
  | 'locked'
  | 'pending'
  | 'issued'
  | 'joined'
  | 'expired'
  | 'revoked'
  | 'failed';

export interface ApiTelegramAccess {
  id?: string;
  student_id?: string;
  course_id: string;
  telegram_user_id?: number | null;
  invitation_link: string | null;
  invitation_status: ApiTelegramInvitationStatus;
  granted_at?: string | null;
  expires_at?: string | null;
  joined_at?: string | null;
  revoked_at?: string | null;
  created_at?: string;
}

export interface ApiCourseCompletionResult {
  course_id: string;
  course_completed: boolean;
  already_completed: boolean;
  completed_lessons: number;
  total_lessons: number;
  completed_at: string | null;
  telegram_access: ApiTelegramAccess | null;
  telegram_provisioning_error?: string;
  certificate?: ApiCertificate | null;
  certificate_error?: string;
}

export interface ApiCompleteLessonResponse {
  lesson_id: string;
  video_completed?: boolean;
  assessment_required?: boolean;
  assessment_passed?: boolean;
  completed: boolean;
  progress_percentage: number;
  watched_seconds: number;
  completed_at: string | null;
  course_completion: ApiCourseCompletionResult | null;
}

export type ApiAssessmentOptionLabel = 'A' | 'B' | 'C' | 'D';

export interface ApiAssessmentSettings {
  id: number;
  default_pass_percentage: number;
  required_question_count: number;
  required_video_completion_percent: number;
  allow_unlimited_attempts: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface ApiLessonAssessment {
  id: string;
  lesson_id: string;
  title: string;
  instructions: string;
  pass_percentage: number | null;
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiStudentAssessmentOverview {
  lesson_id: string;
  lesson_title: string;
  assessment_exists: boolean;
  assessment_published: boolean;
  assessment_id: string | null;
  title: string;
  instructions: string;
  question_count: number;
  required_pass_percentage: number;
  video_completed: boolean;
  assessment_passed: boolean;
  can_start: boolean;
  attempt_count: number;
  highest_score: number | null;
  latest_attempt: {
    id: string;
    attempt_number: number;
    score_percentage: number;
    correct_answers: number;
    incorrect_answers: number;
    total_questions: number;
    required_pass_percentage: number;
    passed: boolean;
    submitted_at: string | null;
  } | null;
}

export interface ApiStudentQuestion {
  id: string;
  question_number: number;
  question_text: string;
  options: Array<{
    id: string;
    option_label: ApiAssessmentOptionLabel;
    option_text: string;
  }>;
}

export interface ApiStartedAssessmentAttempt {
  attempt_id: string;
  attempt_number: number;
  assessment_id: string;
  lesson_id: string;
  lesson_title: string;
  title: string;
  instructions: string;
  total_questions: number;
  required_pass_percentage: number;
  started_at: string;
  questions: ApiStudentQuestion[];
}

export interface ApiGradedQuestionResult {
  question_id: string;
  question_number: number;
  question_text: string;
  selected_option_id: string;
  selected_option_label: ApiAssessmentOptionLabel;
  selected_option_text: string;
  correct_option_id: string;
  correct_option_label: ApiAssessmentOptionLabel;
  correct_option_text: string;
  is_correct: boolean;
  explanation: string;
}

export interface ApiAssessmentResult {
  attempt_id: string;
  attempt_number: number;
  lesson_id: string;
  lesson_title: string;
  total_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  score_percentage: number;
  required_pass_percentage: number;
  passed: boolean;
  submitted_at: string;
  next_lesson_unlocked: boolean;
  course_completion?: ApiCourseCompletionResult | null;
  results: ApiGradedQuestionResult[];
}

export interface ApiAdminQuestionOption {
  id: string;
  question_id: string;
  option_label: ApiAssessmentOptionLabel;
  option_text: string;
  is_correct: boolean;
}

export interface ApiAdminQuestionWithOptions {
  id: string;
  assessment_id: string;
  question_number: number;
  question_text: string;
  explanation: string;
  created_at: string;
  updated_at: string;
  options: ApiAdminQuestionOption[];
}

export interface ApiAdminAssessmentDetail {
  assessment: ApiLessonAssessment | null;
  lesson: {
    id: string;
    course_id: string;
    module_id: string | null;
    title: string;
    sequence_number: number;
  };
  effective_pass_percentage: number;
  questions: ApiAdminQuestionWithOptions[];
  validation: {
    is_valid_to_publish: boolean;
    valid_question_count: number;
    required_question_count: number;
    issues: string[];
  };
}

export interface ApiAdminAssessmentAnalytics {
  summary: {
    total_attempts: number;
    passed_attempts: number;
    failed_attempts: number;
    overall_pass_rate: number;
    average_score: number;
  };
  student_performance: Array<{
    student_id: string;
    student_name: string;
    student_email: string;
    lesson_id: string;
    lesson_title: string;
    course_id: string;
    module_id: string | null;
    attempts_count: number;
    latest_score: number;
    highest_score: number;
    passed: boolean;
    last_attempt_at: string;
  }>;
  lesson_analytics: Array<{
    lesson_id: string;
    course_id: string;
    module_id: string | null;
    sequence_number: number;
    lesson_title: string;
    total_attempts: number;
    passed_students: number;
    failed_students: number;
    pass_rate: number;
    average_score: number;
  }>;
  difficult_questions: Array<{
    question_id: string;
    lesson_id: string;
    lesson_title: string;
    question_number: number;
    question_text: string;
    total_answers: number;
    correct_count: number;
    accuracy_rate: number;
  }>;
}

export interface ApiAdminStudentSummary extends ApiProfile {
  account_status: ApiAccountStatus;
  email_verified: boolean;
  course_id: string | null;
  course_title?: string | null;
  enrollment_status: ApiEnrollmentStatus | null;
  completed_lessons: number;
  remaining_lessons?: number;
  total_lessons: number;
  progress_percentage: number;
  completion_date?: string | null;
  telegram_status: ApiTelegramInvitationStatus;
  last_watched_at: string | null;
  certificate_id?: string | null;
  certificate_code?: string | null;
  certificate_status?: ApiCertificateStatus | 'none';
  certificate_issued_at?: string | null;
}

export interface ApiEnrollmentAnalyticsPoint {
  period: string;
  label: string;
  registrations: number;
  enrollments: number;
  completions: number;
}

export interface ApiLessonCompletionStat {
  lesson_id: string;
  sequence_number: number;
  title: string;
  completed_count: number;
  completion_rate: number;
}

export interface ApiAdminActivityItem {
  id: string;
  type:
    | 'registration'
    | 'approval'
    | 'completion'
    | 'certificate'
    | 'deletion';
  title: string;
  subtitle: string;
  timestamp: string;
}

export interface ApiAdminOverview {
  total_students: number;
  approved_students?: number;
  pending_approvals?: number;
  suspended_accounts?: number;
  active_learners?: number;
  completed_courses: number;
  course_completions?: number;
  currently_learning: number;
  certificates_issued?: number;
  course_title: string | null;
  course_id: string | null;
  total_lessons: number;
  enrollment_analytics?: ApiEnrollmentAnalyticsPoint[];
  completion_analytics?: {
    completed: number;
    in_progress: number;
    not_started: number;
    lesson_completion: ApiLessonCompletionStat[];
  };
  recent_students: ApiAdminStudentSummary[];
  pending_approval_requests?: ApiAdminAccount[];
  recent_activities?: ApiAdminActivityItem[];
}

export interface ApiAdminLessonCompletionRecord {
  lesson_id: string;
  title: string;
  sequence_number: number;
  duration_seconds: number;
  completed: boolean;
  progress_percentage: number;
  watched_seconds: number;
  last_watched_at: string | null;
  completed_at: string | null;
}

export interface ApiAdminStudentDetail {
  profile: ApiProfile & {
    account_status: ApiAccountStatus;
    email_verified: boolean;
    last_sign_in_at?: string | null;
  };
  enrollments: Array<ApiEnrollment & { course_title?: string | null }>;
  learning?: {
    course_id: string | null;
    course_title: string | null;
    total_lessons: number;
    completed_lessons: number;
    remaining_lessons: number;
    progress_percentage: number;
    last_learning_activity: string | null;
    course_completed_at: string | null;
    lessons: ApiAdminLessonCompletionRecord[];
  };
  certificates?: ApiCertificate[];
  telegram_access: ApiTelegramAccess[];
  approval_logs?: ApiAccountApprovalLog[];
  deletion_logs?: ApiStudentDeletionLog[];
}

export interface ApiLessonProgressRecord {
  id: string;
  student_id: string;
  lesson_id: string;
  progress_percentage: number;
  watched_seconds: number;
  last_position_seconds?: number;
  completed: boolean;
  last_watched_at: string | null;
  completed_at: string | null;
}

export interface ApiAdminStudentProgress {
  student: Pick<ApiProfile, 'id' | 'full_name' | 'email'>;
  enrollments: ApiEnrollment[];
  lesson_progress: ApiLessonProgressRecord[];
}

export interface ApiDirectUploadResponse {
  upload_id: string;
  upload_url: string;
  lesson_id: string;
  cors_origin: string;
  playback_policy: 'signed';
  video_status: ApiVideoProcessingStatus;
}
