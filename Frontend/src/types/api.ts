export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LESSON_LOCKED'
  | 'ENROLLMENT_REQUIRED'
  | 'PROGRESS_THRESHOLD_NOT_MET'
  | 'INVALID_SESSION'
  | 'INVALID_WEBHOOK_SECRET'
  | 'CONFIGURATION_ERROR'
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
    details?: unknown;
  };
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export type ApiUserRole = 'student' | 'admin' | 'super_admin';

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
  created_at: string;
  updated_at: string;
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
}

export interface ApiCompleteLessonResponse {
  lesson_id: string;
  completed: boolean;
  progress_percentage: number;
  watched_seconds: number;
  completed_at: string;
  course_completion: ApiCourseCompletionResult;
}

export interface ApiAdminStudentSummary extends ApiProfile {
  course_id: string | null;
  enrollment_status: ApiEnrollmentStatus | null;
  completed_lessons: number;
  total_lessons: number;
  progress_percentage: number;
  telegram_status: ApiTelegramInvitationStatus;
  last_watched_at: string | null;
}

export interface ApiAdminOverview {
  total_students: number;
  completed_courses: number;
  currently_learning: number;
  course_title: string | null;
  course_id: string | null;
  total_lessons: number;
  recent_students: ApiAdminStudentSummary[];
}

export interface ApiAdminStudentDetail {
  profile: ApiProfile;
  enrollments: ApiEnrollment[];
  telegram_access: ApiTelegramAccess[];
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
