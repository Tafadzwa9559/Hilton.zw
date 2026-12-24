import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AccountApprovalLog,
  AccountStatus,
  AuthenticatedUser,
  Certificate,
  Course,
  Enrollment,
  Lesson,
  LessonProgress,
  Profile,
  StudentDeletionLog,
  TelegramAccess,
} from '../types';
import { isSuperAdminRole } from '../types';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors';

export interface ExpandedAdminStudentSummary extends Profile {
  account_status: AccountStatus;
  email_verified: boolean;
  course_id: string | null;
  course_title: string | null;
  enrollment_status: Enrollment['status'] | null;
  completed_lessons: number;
  remaining_lessons: number;
  total_lessons: number;
  progress_percentage: number;
  completion_date: string | null;
  telegram_status: TelegramAccess['invitation_status'] | 'locked';
  last_watched_at: string | null;
  certificate_id: string | null;
  certificate_code: string | null;
  certificate_status: Certificate['status'] | 'none';
  certificate_issued_at: string | null;
}

export interface AdminLessonCompletionRecord {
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

export interface AdminStudentDetailPayload {
  profile: Profile & {
    account_status: AccountStatus;
    email_verified: boolean;
    last_sign_in_at: string | null;
  };
  enrollments: Array<Enrollment & { course_title: string | null }>;
  learning: {
    course_id: string | null;
    course_title: string | null;
    total_lessons: number;
    completed_lessons: number;
    remaining_lessons: number;
    progress_percentage: number;
    last_learning_activity: string | null;
    course_completed_at: string | null;
    lessons: AdminLessonCompletionRecord[];
  };
  certificates: Certificate[];
  telegram_access: TelegramAccess[];
  approval_logs: AccountApprovalLog[];
  deletion_logs: StudentDeletionLog[];
}

export interface AdminActivityItem {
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

export interface AdminOverviewPayload {
  total_students: number;
  approved_students: number;
  pending_approvals: number;
  suspended_accounts: number;
  active_learners: number;
  currently_learning: number;
  completed_courses: number;
  course_completions: number;
  certificates_issued: number;
  course_title: string | null;
  course_id: string | null;
  total_lessons: number;
  enrollment_analytics: Array<{
    period: string;
    label: string;
    registrations: number;
    enrollments: number;
    completions: number;
  }>;
  completion_analytics: {
    completed: number;
    in_progress: number;
    not_started: number;
    lesson_completion: Array<{
      lesson_id: string;
      sequence_number: number;
      title: string;
      completed_count: number;
      completion_rate: number;
    }>;
  };
  recent_students: ExpandedAdminStudentSummary[];
  pending_approval_requests: Array<
    Profile & { account_status: AccountStatus; email_verified: boolean }
  >;
  recent_activities: AdminActivityItem[];
}

export interface DeleteStudentInput {
  mode?: 'soft' | 'permanent';
  reason?: string;
  confirm_email?: string;
}

export interface DeleteStudentResult {
  deleted_user_id: string;
  deletion_mode: 'soft' | 'permanent';
  sessions_revoked: boolean;
  audit_log: StudentDeletionLog;
}

function normalizeStatus(profile: Profile): AccountStatus {
  return profile.account_status ?? 'approved';
}

function normalizeVerified(profile: Profile, status: AccountStatus): boolean {
  return typeof profile.email_verified === 'boolean'
    ? profile.email_verified
    : status !== 'pending_verification';
}

function monthKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  const names = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${names[m - 1] ?? m} ${String(y).slice(-2)}`;
}

export class StudentManagementService {
  async buildExpandedStudents(
    adminSupabase: SupabaseClient,
    options: { includeDeleted?: boolean } = {},
  ): Promise<{
    students: ExpandedAdminStudentSummary[];
    allProfiles: Profile[];
    primaryCourse: Course | null;
    publishedLessons: Lesson[];
    enrollments: Enrollment[];
    progressRows: LessonProgress[];
    certificates: Certificate[];
    approvalLogs: AccountApprovalLog[];
    deletionLogs: StudentDeletionLog[];
  }> {
    const [
      profilesRes,
      coursesRes,
      enrollmentsRes,
      progressRes,
      telegramRes,
      certificatesRes,
      approvalLogsRes,
      deletionLogsRes,
    ] = await Promise.all([
      adminSupabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .returns<Profile[]>(),
      adminSupabase
        .from('courses')
        .select('id, title, description, thumbnail_url, published, created_at, updated_at')
        .order('created_at', { ascending: true })
        .returns<Course[]>(),
      adminSupabase
        .from('enrollments')
        .select('id, student_id, course_id, status, enrolled_at, completed_at')
        .returns<Enrollment[]>(),
      adminSupabase
        .from('lesson_progress')
        .select(
          'id, student_id, lesson_id, progress_percentage, watched_seconds, last_position_seconds, completed, last_watched_at, completed_at',
        )
        .returns<LessonProgress[]>(),
      adminSupabase
        .from('telegram_access')
        .select(
          'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
        )
        .returns<TelegramAccess[]>(),
      adminSupabase
        .from('certificates')
        .select(
          'id, certificate_code, student_id, course_id, enrollment_id, student_full_name, course_title, completed_at, issued_at, issuing_authority, status, revoked_at, revoked_by, revocation_reason, pdf_storage_path, created_at, updated_at',
        )
        .order('issued_at', { ascending: false })
        .returns<Certificate[]>(),
      adminSupabase
        .from('account_approval_logs')
        .select(
          'id, target_user_id, actor_user_id, previous_status, new_status, reason, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(20)
        .returns<AccountApprovalLog[]>(),
      adminSupabase
        .from('student_deletion_logs')
        .select(
          'id, deleted_user_id, deleted_user_email, deleted_user_name, deleted_user_role, deletion_mode, actor_user_id, reason, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(20)
        .returns<StudentDeletionLog[]>(),
    ]);

    if (profilesRes.error) {
      throw new AppError(
        'Failed to retrieve students',
        'DATABASE_ERROR',
        500,
        profilesRes.error.message,
      );
    }

    const allProfiles = profilesRes.data ?? [];
    const courses = coursesRes.data ?? [];
    const courseTitleMap = new Map(courses.map((c) => [c.id, c.title]));
    const primaryCourse = courses.find((c) => c.published) ?? courses[0] ?? null;

    let publishedLessons: Lesson[] = [];
    if (primaryCourse) {
      const { data: lessons } = await adminSupabase
        .from('lessons')
        .select(
          'id, course_id, module_id, title, description, video_id, mux_upload_id, mux_asset_id, mux_playback_id, video_status, video_error_message, video_aspect_ratio, duration_seconds, sequence_number, published, created_at, updated_at',
        )
        .eq('course_id', primaryCourse.id)
        .eq('published', true)
        .order('sequence_number', { ascending: true })
        .returns<Lesson[]>();
      publishedLessons = lessons ?? [];
    }

    const publishedLessonIds = new Set(publishedLessons.map((l) => l.id));
    const totalLessons = publishedLessonIds.size;
    const enrollments = enrollmentsRes.data ?? [];
    const progressRows = progressRes.data ?? [];
    const telegramRows = telegramRes.data ?? [];
    // Gracefully handle pre-migration environments where certificates/logs tables may not exist yet
    const certificates = certificatesRes.error ? [] : (certificatesRes.data ?? []);
    const approvalLogs = approvalLogsRes.error ? [] : (approvalLogsRes.data ?? []);
    const deletionLogs = deletionLogsRes.error ? [] : (deletionLogsRes.data ?? []);

    const studentProfiles = allProfiles.filter((p) => {
      if (p.role !== 'student') return false;
      const st = normalizeStatus(p);
      if (!options.includeDeleted && st === 'deleted') return false;
      return true;
    });

    const students: ExpandedAdminStudentSummary[] = studentProfiles.map((profile) => {
      const accountStatus = normalizeStatus(profile);
      const emailVerified = normalizeVerified(profile, accountStatus);

      const studentEnrollment = primaryCourse
        ? enrollments.find(
            (e) => e.student_id === profile.id && e.course_id === primaryCourse.id,
          )
        : enrollments.find((e) => e.student_id === profile.id);

      const studentProgress = progressRows.filter(
        (p) =>
          p.student_id === profile.id &&
          (publishedLessonIds.size === 0 || publishedLessonIds.has(p.lesson_id)),
      );

      const completedLessons = studentProgress.filter((p) => p.completed).length;
      const remainingLessons = Math.max(0, totalLessons - completedLessons);
      const progressPercentage =
        totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

      const lastWatched =
        studentProgress
          .map((p) => p.last_watched_at)
          .filter((v): v is string => Boolean(v))
          .sort()
          .pop() ?? null;

      const studentTelegram = primaryCourse
        ? telegramRows.find(
            (t) => t.student_id === profile.id && t.course_id === primaryCourse.id,
          )
        : telegramRows.find((t) => t.student_id === profile.id);

      const studentCert = primaryCourse
        ? certificates.find(
            (c) => c.student_id === profile.id && c.course_id === primaryCourse.id,
          )
        : certificates.find((c) => c.student_id === profile.id);

      const resolvedCourseId = studentEnrollment?.course_id ?? primaryCourse?.id ?? null;

      return {
        ...profile,
        account_status: accountStatus,
        email_verified: emailVerified,
        course_id: resolvedCourseId,
        course_title: resolvedCourseId
          ? (courseTitleMap.get(resolvedCourseId) ?? primaryCourse?.title ?? null)
          : null,
        enrollment_status: studentEnrollment?.status ?? null,
        completed_lessons: completedLessons,
        remaining_lessons: remainingLessons,
        total_lessons: totalLessons,
        progress_percentage: progressPercentage,
        completion_date: studentEnrollment?.completed_at ?? null,
        telegram_status: studentTelegram?.invitation_status ?? 'locked',
        last_watched_at: lastWatched,
        certificate_id: studentCert?.id ?? null,
        certificate_code: studentCert?.certificate_code ?? null,
        certificate_status: studentCert?.status ?? 'none',
        certificate_issued_at: studentCert?.issued_at ?? null,
      };
    });

    return {
      students,
      allProfiles,
      primaryCourse,
      publishedLessons,
      enrollments,
      progressRows,
      certificates,
      approvalLogs,
      deletionLogs,
    };
  }

  async getAdminOverview(
    adminSupabase: SupabaseClient,
  ): Promise<AdminOverviewPayload> {
    const {
      students,
      allProfiles,
      primaryCourse,
      publishedLessons,
      enrollments,
      progressRows,
      certificates,
      approvalLogs,
      deletionLogs,
    } = await this.buildExpandedStudents(adminSupabase, { includeDeleted: false });

    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));

    const totalStudents = students.length;
    const approvedStudents = students.filter(
      (s) => s.account_status === 'approved',
    ).length;
    const pendingApprovals = allProfiles.filter(
      (p) => normalizeStatus(p) === 'pending_approval',
    ).length;
    const suspendedAccounts = allProfiles.filter(
      (p) => normalizeStatus(p) === 'suspended',
    ).length;

    const completedCourses = students.filter(
      (s) => s.enrollment_status === 'completed',
    ).length;
    const activeLearners = students.filter(
      (s) => s.enrollment_status === 'active' && s.account_status === 'approved',
    ).length;
    const notStartedCount = Math.max(
      0,
      totalStudents - completedCourses - activeLearners,
    );
    const activeCertificatesCount = certificates.filter(
      (c) => c.status === 'active',
    ).length;

    // Build real monthly enrollment/registration/completion analytics from actual rows
    const bucketMap = new Map<
      string,
      { registrations: number; enrollments: number; completions: number }
    >();

    const touchBucket = (iso: string | null | undefined) => {
      if (!iso) return null;
      const key = monthKey(iso);
      if (key === 'unknown') return null;
      let bucket = bucketMap.get(key);
      if (!bucket) {
        bucket = { registrations: 0, enrollments: 0, completions: 0 };
        bucketMap.set(key, bucket);
      }
      return bucket;
    };

    for (const s of students) {
      const b = touchBucket(s.created_at);
      if (b) b.registrations += 1;
    }
    for (const e of enrollments) {
      const b = touchBucket(e.enrolled_at);
      if (b) b.enrollments += 1;
      if (e.status === 'completed' && e.completed_at) {
        const cb = touchBucket(e.completed_at);
        if (cb) cb.completions += 1;
      }
    }

    const enrollmentAnalytics = Array.from(bucketMap.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-6)
      .map(([period, vals]) => ({
        period,
        label: formatMonthLabel(period),
        ...vals,
      }));

    // Real per-lesson completion metrics
    const enrolledStudentCount = Math.max(
      1,
      students.filter((s) => s.enrollment_status !== null).length,
    );
    const lessonCompletion = publishedLessons.map((lesson) => {
      const completedCount = progressRows.filter(
        (p) => p.lesson_id === lesson.id && p.completed,
      ).length;
      return {
        lesson_id: lesson.id,
        sequence_number: lesson.sequence_number,
        title: lesson.title,
        completed_count: completedCount,
        completion_rate:
          students.length > 0
            ? Math.min(100, Math.round((completedCount / enrolledStudentCount) * 100))
            : 0,
      };
    });

    const pendingApprovalRequests = allProfiles
      .filter((p) => normalizeStatus(p) === 'pending_approval')
      .slice(0, 5)
      .map((p) => ({
        ...p,
        account_status: normalizeStatus(p),
        email_verified: normalizeVerified(p, normalizeStatus(p)),
      }));

    // Real recent platform activities merged chronologically
    const activities: AdminActivityItem[] = [];

    for (const s of students.slice(0, 6)) {
      activities.push({
        id: `reg-${s.id}`,
        type: 'registration',
        title: `${s.full_name || s.email} registered`,
        subtitle: `Status: ${s.account_status.replace('_', ' ')}`,
        timestamp: s.created_at,
      });
    }

    for (const cert of certificates.slice(0, 6)) {
      activities.push({
        id: `cert-${cert.id}`,
        type: 'certificate',
        title: `Certificate ${cert.certificate_code} issued`,
        subtitle: `${cert.student_full_name} — ${cert.course_title}`,
        timestamp: cert.issued_at,
      });
    }

    for (const log of approvalLogs.slice(0, 6)) {
      const target = profileMap.get(log.target_user_id);
      activities.push({
        id: `appr-${log.id}`,
        type: 'approval',
        title: `Account moved to ${log.new_status.replace('_', ' ')}`,
        subtitle: target?.full_name || target?.email || log.target_user_id,
        timestamp: log.created_at,
      });
    }

    for (const del of deletionLogs.slice(0, 4)) {
      activities.push({
        id: `del-${del.id}`,
        type: 'deletion',
        title: `Student account ${del.deletion_mode === 'permanent' ? 'permanently deleted' : 'deactivated'}`,
        subtitle: del.deleted_user_name || del.deleted_user_email,
        timestamp: del.created_at,
      });
    }

    const recentActivities = activities
      .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
      .slice(0, 10);

    return {
      total_students: totalStudents,
      approved_students: approvedStudents,
      pending_approvals: pendingApprovals,
      suspended_accounts: suspendedAccounts,
      active_learners: activeLearners,
      currently_learning: activeLearners,
      completed_courses: completedCourses,
      course_completions: completedCourses,
      certificates_issued: activeCertificatesCount,
      course_title: primaryCourse?.title ?? null,
      course_id: primaryCourse?.id ?? null,
      total_lessons: publishedLessons.length,
      enrollment_analytics: enrollmentAnalytics,
      completion_analytics: {
        completed: completedCourses,
        in_progress: activeLearners,
        not_started: notStartedCount,
        lesson_completion: lessonCompletion,
      },
      recent_students: students.slice(0, 5),
      pending_approval_requests: pendingApprovalRequests,
      recent_activities: recentActivities,
    };
  }

  async getStudentDetail(
    adminSupabase: SupabaseClient,
    studentId: string,
  ): Promise<AdminStudentDetailPayload> {
    const { data: student, error } = await adminSupabase
      .from('profiles')
      .select('*')
      .eq('id', studentId)
      .maybeSingle<Profile>();

    if (error) {
      throw new AppError(
        'Failed to retrieve student profile',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!student) {
      throw notFound('Student not found');
    }

    const [
      coursesRes,
      enrollmentsRes,
      progressRes,
      certificatesRes,
      telegramRes,
      approvalLogsRes,
      deletionLogsRes,
    ] = await Promise.all([
      adminSupabase
        .from('courses')
        .select('id, title, published')
        .order('created_at', { ascending: true })
        .returns<Pick<Course, 'id' | 'title' | 'published'>[]>(),
      adminSupabase
        .from('enrollments')
        .select('id, student_id, course_id, status, enrolled_at, completed_at')
        .eq('student_id', studentId)
        .returns<Enrollment[]>(),
      adminSupabase
        .from('lesson_progress')
        .select(
          'id, student_id, lesson_id, progress_percentage, watched_seconds, last_position_seconds, completed, last_watched_at, completed_at',
        )
        .eq('student_id', studentId)
        .returns<LessonProgress[]>(),
      adminSupabase
        .from('certificates')
        .select(
          'id, certificate_code, student_id, course_id, enrollment_id, student_full_name, course_title, completed_at, issued_at, issuing_authority, status, revoked_at, revoked_by, revocation_reason, pdf_storage_path, created_at, updated_at',
        )
        .eq('student_id', studentId)
        .order('issued_at', { ascending: false })
        .returns<Certificate[]>(),
      adminSupabase
        .from('telegram_access')
        .select(
          'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
        )
        .eq('student_id', studentId)
        .returns<TelegramAccess[]>(),
      adminSupabase
        .from('account_approval_logs')
        .select(
          'id, target_user_id, actor_user_id, previous_status, new_status, reason, created_at',
        )
        .eq('target_user_id', studentId)
        .order('created_at', { ascending: false })
        .returns<AccountApprovalLog[]>(),
      adminSupabase
        .from('student_deletion_logs')
        .select(
          'id, deleted_user_id, deleted_user_email, deleted_user_name, deleted_user_role, deletion_mode, actor_user_id, reason, created_at',
        )
        .eq('deleted_user_id', studentId)
        .order('created_at', { ascending: false })
        .returns<StudentDeletionLog[]>(),
    ]);

    // Safely read last_sign_in_at from Supabase Auth Admin API when available
    let lastSignInAt: string | null = null;
    try {
      const authAdmin = adminSupabase.auth?.admin as
        | {
            getUserById?: (
              id: string,
            ) => Promise<{
              data?: { user?: { last_sign_in_at?: string | null } | null };
            }>;
          }
        | undefined;
      if (authAdmin?.getUserById) {
        const authRes = await authAdmin.getUserById(studentId);
        lastSignInAt = authRes?.data?.user?.last_sign_in_at ?? null;
      }
    } catch {
      lastSignInAt = null;
    }

    const courses = coursesRes.data ?? [];
    const courseTitleMap = new Map(courses.map((c) => [c.id, c.title]));
    const enrollments = (enrollmentsRes.data ?? []).map((e) => ({
      ...e,
      course_title: courseTitleMap.get(e.course_id) ?? null,
    }));

    const primaryCourse =
      courses.find((c) => c.id === enrollments[0]?.course_id) ??
      courses.find((c) => c.published) ??
      courses[0] ??
      null;

    let publishedLessons: Lesson[] = [];
    if (primaryCourse) {
      const { data: lessons } = await adminSupabase
        .from('lessons')
        .select(
          'id, course_id, title, duration_seconds, sequence_number, published',
        )
        .eq('course_id', primaryCourse.id)
        .eq('published', true)
        .order('sequence_number', { ascending: true })
        .returns<Lesson[]>();
      publishedLessons = lessons ?? [];
    }

    const progressMap = new Map(
      (progressRes.data ?? []).map((p) => [p.lesson_id, p]),
    );

    const lessonRecords: AdminLessonCompletionRecord[] = publishedLessons.map(
      (lesson) => {
        const prog = progressMap.get(lesson.id);
        return {
          lesson_id: lesson.id,
          title: lesson.title,
          sequence_number: lesson.sequence_number,
          duration_seconds: lesson.duration_seconds,
          completed: Boolean(prog?.completed),
          progress_percentage: Number(prog?.progress_percentage ?? 0),
          watched_seconds: prog?.watched_seconds ?? 0,
          last_watched_at: prog?.last_watched_at ?? null,
          completed_at: prog?.completed_at ?? null,
        };
      },
    );

    const completedLessons = lessonRecords.filter((l) => l.completed).length;
    const totalLessons = lessonRecords.length;
    const remainingLessons = Math.max(0, totalLessons - completedLessons);
    const progressPercentage =
      totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

    const lastLearningActivity =
      lessonRecords
        .map((l) => l.last_watched_at || l.completed_at)
        .filter((v): v is string => Boolean(v))
        .sort()
        .pop() ?? null;

    const primaryEnrollment = primaryCourse
      ? enrollments.find((e) => e.course_id === primaryCourse.id)
      : enrollments[0];

    const status = normalizeStatus(student);

    return {
      profile: {
        ...student,
        account_status: status,
        email_verified: normalizeVerified(student, status),
        last_sign_in_at: lastSignInAt,
      },
      enrollments,
      learning: {
        course_id: primaryCourse?.id ?? null,
        course_title: primaryCourse?.title ?? null,
        total_lessons: totalLessons,
        completed_lessons: completedLessons,
        remaining_lessons: remainingLessons,
        progress_percentage: progressPercentage,
        last_learning_activity: lastLearningActivity,
        course_completed_at: primaryEnrollment?.completed_at ?? null,
        lessons: lessonRecords,
      },
      certificates: certificatesRes.error ? [] : (certificatesRes.data ?? []),
      telegram_access: telegramRes.data ?? [],
      approval_logs: approvalLogsRes.error ? [] : (approvalLogsRes.data ?? []),
      deletion_logs: deletionLogsRes.error ? [] : (deletionLogsRes.data ?? []),
    };
  }

  /**
   * Safely deletes or deactivates a student account.
   *
   * - Default mode ('soft'): deactivates profile (`account_status = 'deleted'`),
   *   revokes active video sessions, suspends enrollments, bans/signs out Supabase
   *   Auth sessions, and records immutable audit trail.
   * - Permanent mode ('permanent'): strictly Super Admin-only with explicit
   *   email confirmation; records immutable audit entry first, cleans up
   *   dependent rows safely, and removes the Supabase Auth user with zero orphans.
   */
  async deleteStudent(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    studentId: string,
    input: DeleteStudentInput = {},
  ): Promise<DeleteStudentResult> {
    const mode = input.mode ?? 'soft';
    const reason = input.reason?.trim() || null;

    if (actor.id === studentId) {
      throw badRequest('You cannot delete your own account.');
    }

    const { data: target, error: targetError } = await adminSupabase
      .from('profiles')
      .select('*')
      .eq('id', studentId)
      .maybeSingle<Profile>();

    if (targetError) {
      throw new AppError(
        'Failed to load student account for deletion',
        'DATABASE_ERROR',
        500,
        targetError.message,
      );
    }

    if (!target) {
      throw notFound('Student account not found');
    }

    if (target.role !== 'student') {
      throw forbidden(
        'Administrator and Super Admin accounts cannot be deleted through student management.',
      );
    }

    if (mode === 'permanent') {
      if (!isSuperAdminRole(actor.role)) {
        throw forbidden(
          'Permanent student deletion requires Super Admin privileges.',
        );
      }
      if (
        !input.confirm_email ||
        input.confirm_email.trim().toLowerCase() !== target.email.toLowerCase()
      ) {
        throw badRequest(
          'Explicit email confirmation is required before permanently deleting a student account.',
        );
      }
    }

    const previousStatus = normalizeStatus(target);
    const nowIso = new Date().toISOString();

    // 1. Revoke all active video playback sessions immediately
    await adminSupabase
      .from('video_sessions')
      .update({ status: 'revoked' })
      .eq('student_id', studentId)
      .eq('status', 'active');

    // 2. Write immutable deletion audit log BEFORE permanent removal
    const { data: auditLog, error: auditError } = await adminSupabase
      .from('student_deletion_logs')
      .insert({
        deleted_user_id: target.id,
        deleted_user_email: target.email,
        deleted_user_name: target.full_name || '',
        deleted_user_role: target.role,
        deletion_mode: mode,
        actor_user_id: actor.id,
        reason,
      })
      .select(
        'id, deleted_user_id, deleted_user_email, deleted_user_name, deleted_user_role, deletion_mode, actor_user_id, reason, created_at',
      )
      .single<StudentDeletionLog>();

    if (auditError || !auditLog) {
      throw new AppError(
        'Failed to record student deletion audit log',
        'DATABASE_ERROR',
        500,
        auditError?.message,
      );
    }

    let sessionsRevoked = true;
    const authAdmin = adminSupabase.auth?.admin as
      | {
          updateUserById?: (
            id: string,
            attrs: Record<string, unknown>,
          ) => Promise<{ error?: { message?: string } | null }>;
          deleteUser?: (
            id: string,
          ) => Promise<{ error?: { message?: string } | null }>;
        }
      | undefined;

    if (mode === 'soft') {
      // Mark profile softly deleted and suspend active enrollments
      const { error: softErr } = await adminSupabase
        .from('profiles')
        .update({
          account_status: 'deleted',
          deleted_at: nowIso,
          deleted_by: actor.id,
          status_updated_at: nowIso,
          status_reason: reason ?? 'Deactivated by administrator',
        })
        .eq('id', studentId);

      if (softErr) {
        throw new AppError(
          'Failed to deactivate student profile',
          'DATABASE_ERROR',
          500,
          softErr.message,
        );
      }

      await adminSupabase
        .from('enrollments')
        .update({ status: 'suspended' })
        .eq('student_id', studentId)
        .eq('status', 'active');

      // Record approval status transition as well
      await adminSupabase.from('account_approval_logs').insert({
        target_user_id: target.id,
        actor_user_id: actor.id,
        previous_status: previousStatus,
        new_status: 'deleted',
        reason: reason ?? 'Student account deactivated',
      });

      // Ban user in Supabase Auth to revoke refresh tokens & prevent new sessions
      if (authAdmin?.updateUserById) {
        try {
          const banRes = await authAdmin.updateUserById(studentId, {
            ban_duration: '876000h',
          });
          if (banRes?.error) {
            sessionsRevoked = false;
          }
        } catch {
          sessionsRevoked = false;
        }
      }
    } else {
      // Permanent deletion: clean up dependent tables cleanly to leave zero orphans
      await Promise.all([
        adminSupabase.from('video_sessions').delete().eq('student_id', studentId),
        adminSupabase.from('lesson_progress').delete().eq('student_id', studentId),
        adminSupabase.from('telegram_access').delete().eq('student_id', studentId),
        adminSupabase.from('certificates').delete().eq('student_id', studentId),
        adminSupabase
          .from('account_approval_logs')
          .delete()
          .eq('target_user_id', studentId),
      ]);

      await adminSupabase.from('enrollments').delete().eq('student_id', studentId);

      if (authAdmin?.deleteUser) {
        const delAuthRes = await authAdmin.deleteUser(studentId);
        if (delAuthRes?.error) {
          throw new AppError(
            'Failed to remove student from Supabase Auth',
            'EXTERNAL_SERVICE_ERROR',
            500,
            delAuthRes.error.message,
          );
        }
      }

      // Ensure profile row is removed (in live Postgres, auth.users ON DELETE CASCADE
      // removes it; this also cleans up consistently in non-cascading test stores)
      await adminSupabase.from('profiles').delete().eq('id', studentId);
    }

    return {
      deleted_user_id: target.id,
      deletion_mode: mode,
      sessions_revoked: sessionsRevoked,
      audit_log: {
        ...auditLog,
        actor_name: actor.profile.full_name,
        actor_email: actor.email,
      },
    };
  }
}
