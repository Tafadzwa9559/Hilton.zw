export type UserRole = 'student' | 'admin' | 'super_admin';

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
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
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
  completed: boolean;
  last_watched_at: string | null;
  completed_at: string | null;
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
}
