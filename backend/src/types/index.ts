export type UserRole = 'student' | 'admin' | 'super_admin';

export type AccountStatus =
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

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: UserRole;
  account_status?: AccountStatus;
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

export type CertificateStatus = 'active' | 'revoked';

export interface Certificate {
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
  status: CertificateStatus;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation_reason: string | null;
  pdf_storage_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface CertificateVerificationResult {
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

export interface StudentDeletionLog {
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

export interface AccountApprovalLog {
  id: string;
  target_user_id: string;
  actor_user_id: string;
  actor_name?: string;
  actor_email?: string;
  previous_status: AccountStatus;
  new_status: AccountStatus;
  reason: string | null;
  created_at: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  profile: Profile;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface CourseModule {
  id: string;
  course_id: string;
  title: string;
  description: string;
  sequence_number: number;
  created_at: string;
  updated_at: string;
}

export type VideoProcessingStatus =
  | 'none'
  | 'waiting_upload'
  | 'uploading'
  | 'processing'
  | 'ready'
  | 'errored';

export interface Lesson {
  id: string;
  course_id: string;
  module_id: string | null;
  title: string;
  description: string;
  video_id: string | null;
  mux_upload_id: string | null;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  video_status: VideoProcessingStatus;
  video_error_message: string | null;
  video_aspect_ratio: string | null;
  duration_seconds: number;
  sequence_number: number;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export type EnrollmentStatus = 'active' | 'completed' | 'suspended';

export interface Enrollment {
  id: string;
  student_id: string;
  course_id: string;
  status: EnrollmentStatus;
  enrolled_at: string;
  completed_at: string | null;
}

export interface LessonProgress {
  id: string;
  student_id: string;
  lesson_id: string;
  progress_percentage: number;
  watched_seconds: number;
  last_position_seconds: number;
  video_completed?: boolean;
  video_completed_at?: string | null;
  assessment_passed?: boolean;
  assessment_passed_at?: string | null;
  completed: boolean;
  last_watched_at: string | null;
  completed_at: string | null;
}

export type AssessmentOptionLabel = 'A' | 'B' | 'C' | 'D';

export interface AssessmentSettings {
  id: number;
  default_pass_percentage: number;
  required_question_count: number;
  required_video_completion_percent: number;
  allow_unlimited_attempts: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface LessonAssessment {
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

export interface AssessmentQuestion {
  id: string;
  assessment_id: string;
  question_number: number;
  question_text: string;
  explanation: string;
  created_at: string;
  updated_at: string;
}

export interface AssessmentOption {
  id: string;
  question_id: string;
  option_label: AssessmentOptionLabel;
  option_text: string;
  is_correct: boolean;
  created_at?: string;
}

export interface StudentAssessmentAttempt {
  id: string;
  student_id: string;
  lesson_id: string;
  assessment_id: string;
  attempt_number: number;
  status: 'in_progress' | 'submitted';
  total_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  score_percentage: number;
  required_pass_percentage: number;
  passed: boolean;
  started_at: string;
  submitted_at: string | null;
}

export interface StudentAssessmentAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option_id: string;
  is_correct: boolean;
  created_at: string;
}

export type VideoSessionStatus = 'active' | 'completed' | 'expired' | 'revoked';

export interface VideoSession {
  id: string;
  student_id: string;
  lesson_id: string;
  session_token_hash: string;
  started_at: string;
  last_heartbeat_at: string;
  accumulated_watch_seconds: number;
  status: VideoSessionStatus;
}

export type TelegramInvitationStatus =
  | 'pending'
  | 'issued'
  | 'joined'
  | 'expired'
  | 'revoked'
  | 'failed';

export interface TelegramAccess {
  id: string;
  student_id: string;
  course_id: string;
  telegram_user_id: number | null;
  invitation_link: string | null;
  invitation_status: TelegramInvitationStatus;
  granted_at: string | null;
  expires_at: string | null;
  joined_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export type LessonAccessState = 'completed' | 'unlocked' | 'locked';

export interface StudentLessonView {
  id: string;
  course_id: string;
  module_id: string | null;
  title: string;
  description: string | null;
  duration_seconds: number;
  sequence_number: number;
  video_status: VideoProcessingStatus;
  status: LessonAccessState;
  progress_percentage: number;
  watched_seconds: number;
  last_position_seconds: number;
  video_completed?: boolean;
  assessment_passed?: boolean;
  completed: boolean;
  completed_at: string | null;
}

export interface AuthorizedPlaybackInfo {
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

export interface CourseProgressSummary {
  course_id: string;
  enrollment_status: EnrollmentStatus | null;
  total_lessons: number;
  completed_lessons: number;
  progress_percentage: number;
  next_lesson_id: string | null;
  course_completed: boolean;
  completed_at: string | null;
}

export interface CompletionEvaluationResult {
  course_id: string;
  course_completed: boolean;
  already_completed: boolean;
  completed_lessons: number;
  total_lessons: number;
  completed_at: string | null;
  telegram_access: TelegramAccess | null;
  telegram_provisioning_error?: string;
  certificate?: Certificate | null;
  certificate_error?: string;
}
