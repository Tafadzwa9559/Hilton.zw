import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthenticatedUser,
  Certificate,
  CertificateVerificationResult,
  Course,
  Enrollment,
  Lesson,
  LessonProgress,
  Profile,
} from '../types';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { generateCertificatePdf } from '../utils/certificate-pdf';

const ISSUING_AUTHORITY = 'Hilton.zw Forex Trading Academy';

const CERTIFICATE_SELECT_COLUMNS =
  'id, certificate_code, student_id, course_id, enrollment_id, student_full_name, course_title, completed_at, issued_at, issuing_authority, status, revoked_at, revoked_by, revocation_reason, pdf_storage_path, created_at, updated_at';

function generateUniqueCertificateCode(date: Date): string {
  const year = date.getUTCFullYear();
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `HZ-${year}-${hex}`;
}

/**
 * Masks a student's full name for public verification so authenticity can be
 * confirmed without exposing private personal information (email, phone, ID).
 * Example: "Tendai Moyo" -> "Tendai M."
 */
export function formatPrivacySafeRecipientName(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Verified Graduate';
  if (parts.length === 1) return parts[0];
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() ?? '';
  return `${first} ${lastInitial}.`;
}

export class CertificateService {
  private readonly nowProvider: () => Date;

  constructor(nowProvider: () => Date = () => new Date()) {
    this.nowProvider = nowProvider;
  }

  /**
   * Authoritatively verifies course completion server-side and idempotently
   * issues a unique certificate for (studentId, courseId).
   *
   * Never trusts frontend progress flags. Requires:
   * - Approved, email-verified student account
   * - Published course
   * - Completed enrollment
   * - Every published lesson completed in lesson_progress
   */
  async issueCertificateForCompletedCourse(
    adminSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<Certificate> {
    // 1. Verify student account is approved and email-verified
    const { data: profile, error: profileError } = await adminSupabase
      .from('profiles')
      .select('*')
      .eq('id', studentId)
      .maybeSingle<Profile>();

    if (profileError) {
      throw new AppError(
        'Failed to verify student profile for certificate issuance',
        'DATABASE_ERROR',
        500,
        profileError.message,
      );
    }

    if (!profile) {
      throw notFound('Student profile not found');
    }

    const accountStatus = profile.account_status ?? 'approved';
    const emailVerified =
      typeof profile.email_verified === 'boolean'
        ? profile.email_verified
        : accountStatus !== 'pending_verification';

    if (accountStatus !== 'approved' || !emailVerified) {
      throw forbidden(
        'Certificates can only be issued to email-verified and Super Admin-approved accounts.',
      );
    }

    // 2. Return existing certificate idempotently if already issued
    const { data: existing, error: existingError } = await adminSupabase
      .from('certificates')
      .select(CERTIFICATE_SELECT_COLUMNS)
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .maybeSingle<Certificate>();

    if (existingError) {
      throw new AppError(
        'Failed to check existing certificate record',
        'DATABASE_ERROR',
        500,
        existingError.message,
      );
    }

    if (existing) {
      return existing;
    }

    // 3. Verify course exists
    const { data: course, error: courseError } = await adminSupabase
      .from('courses')
      .select('id, title, published')
      .eq('id', courseId)
      .maybeSingle<Pick<Course, 'id' | 'title' | 'published'>>();

    if (courseError) {
      throw new AppError(
        'Failed to verify course for certificate issuance',
        'DATABASE_ERROR',
        500,
        courseError.message,
      );
    }

    if (!course) {
      throw notFound('Course not found');
    }

    // 4. Verify enrollment is completed
    const { data: enrollment, error: enrollmentError } = await adminSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .eq('status', 'completed')
      .limit(1)
      .maybeSingle<Enrollment>();

    if (enrollmentError) {
      throw new AppError(
        'Failed to verify course completion status',
        'DATABASE_ERROR',
        500,
        enrollmentError.message,
      );
    }

    if (!enrollment) {
      throw forbidden(
        'Course must be completed before a certificate can be issued.',
      );
    }

    // 5. Independently verify ALL published lessons are completed in lesson_progress
    const { data: lessons, error: lessonsError } = await adminSupabase
      .from('lessons')
      .select('id')
      .eq('course_id', courseId)
      .eq('published', true)
      .returns<Pick<Lesson, 'id'>[]>();

    if (lessonsError) {
      throw new AppError(
        'Failed to verify course lessons for certificate issuance',
        'DATABASE_ERROR',
        500,
        lessonsError.message,
      );
    }

    const requiredLessonIds = (lessons ?? []).map((l) => l.id);
    if (requiredLessonIds.length === 0) {
      throw badRequest(
        'Course has no published lessons and is not eligible for certification.',
      );
    }

    const { data: progressRows, error: progressError } = await adminSupabase
      .from('lesson_progress')
      .select('*')
      .eq('student_id', studentId)
      .in('lesson_id', requiredLessonIds)
      .returns<LessonProgress[]>();

    if (progressError) {
      throw new AppError(
        'Failed to verify lesson progress for certificate issuance',
        'DATABASE_ERROR',
        500,
        progressError.message,
      );
    }

    const completedSet = new Set(
      (progressRows ?? [])
        .filter((r) => {
          const videoDone = r.video_completed ?? r.completed;
          const assessmentDone = r.assessment_passed ?? r.completed;
          return r.completed && videoDone && assessmentDone;
        })
        .map((r) => r.lesson_id),
    );
    const allCompleted = requiredLessonIds.every((id) => completedSet.has(id));

    if (!allCompleted) {
      throw forbidden(
        'All required published lesson videos and assessments must be passed before a certificate is issued.',
      );
    }

    // 6. Generate unique certificate ID and insert safely (handling rare races/collisions)
    const now = this.nowProvider();
    const nowIso = now.toISOString();
    const completedAt = enrollment.completed_at ?? nowIso;
    const studentFullName = profile.full_name?.trim() || profile.email;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateUniqueCertificateCode(now);

      const { data: created, error: insertError } = await adminSupabase
        .from('certificates')
        .insert({
          certificate_code: code,
          student_id: studentId,
          course_id: courseId,
          enrollment_id: enrollment.id,
          student_full_name: studentFullName,
          course_title: course.title,
          completed_at: completedAt,
          issued_at: nowIso,
          issuing_authority: ISSUING_AUTHORITY,
          status: 'active',
          revoked_at: null,
          revoked_by: null,
          revocation_reason: null,
          pdf_storage_path: `certificates/${studentId}/${code}.pdf`,
        })
        .select(CERTIFICATE_SELECT_COLUMNS)
        .single<Certificate>();

      if (!insertError && created) {
        return created;
      }

      // Check for concurrent unique (student_id, course_id) race
      if (insertError?.code === '23505') {
        const { data: raceExisting } = await adminSupabase
          .from('certificates')
          .select(CERTIFICATE_SELECT_COLUMNS)
          .eq('student_id', studentId)
          .eq('course_id', courseId)
          .maybeSingle<Certificate>();

        if (raceExisting) {
          return raceExisting;
        }
        // Otherwise code collision -> retry with fresh random code
        continue;
      }

      throw new AppError(
        'Failed to create course completion certificate',
        'DATABASE_ERROR',
        500,
        insertError?.message,
      );
    }

    throw new AppError(
      'Unable to allocate a unique certificate ID after multiple attempts',
      'INTERNAL_ERROR',
      500,
    );
  }

  async listStudentCertificates(
    adminSupabase: SupabaseClient,
    studentId: string,
  ): Promise<Certificate[]> {
    const { data, error } = await adminSupabase
      .from('certificates')
      .select(CERTIFICATE_SELECT_COLUMNS)
      .eq('student_id', studentId)
      .order('issued_at', { ascending: false })
      .returns<Certificate[]>();

    if (error) {
      throw new AppError(
        'Failed to retrieve student certificates',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    return data ?? [];
  }

  async renderStudentCertificatePdf(
    adminSupabase: SupabaseClient,
    studentId: string,
    certificateId: string,
    verificationBaseUrl?: string,
  ): Promise<{ certificate: Certificate; pdf: Uint8Array; filename: string }> {
    const { data: cert, error } = await adminSupabase
      .from('certificates')
      .select(CERTIFICATE_SELECT_COLUMNS)
      .eq('id', certificateId)
      .maybeSingle<Certificate>();

    if (error) {
      throw new AppError(
        'Failed to load certificate record',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!cert) {
      throw notFound('Certificate not found');
    }

    if (cert.student_id !== studentId) {
      throw forbidden('You are not authorized to access this certificate');
    }

    if (cert.status !== 'active') {
      throw forbidden('This certificate has been revoked and cannot be downloaded');
    }

    const pdf = generateCertificatePdf({
      certificateCode: cert.certificate_code,
      studentFullName: cert.student_full_name,
      courseTitle: cert.course_title,
      completedAt: cert.completed_at,
      issuedAt: cert.issued_at,
      issuingAuthority: cert.issuing_authority,
      verificationBaseUrl,
    });

    return {
      certificate: cert,
      pdf,
      filename: `Hilton-zw-Certificate-${cert.certificate_code}.pdf`,
    };
  }

  async listAdminCertificates(
    adminSupabase: SupabaseClient,
    filters: { search?: string; status?: 'all' | 'active' | 'revoked' } = {},
  ): Promise<Certificate[]> {
    const { data, error } = await adminSupabase
      .from('certificates')
      .select(CERTIFICATE_SELECT_COLUMNS)
      .order('issued_at', { ascending: false })
      .returns<Certificate[]>();

    if (error) {
      throw new AppError(
        'Failed to retrieve issued certificates',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    let rows = data ?? [];
    if (filters.status && filters.status !== 'all') {
      rows = rows.filter((c) => c.status === filters.status);
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (c) =>
          c.student_full_name.toLowerCase().includes(q) ||
          c.certificate_code.toLowerCase().includes(q) ||
          c.course_title.toLowerCase().includes(q),
      );
    }
    return rows;
  }

  async renderAdminCertificatePdf(
    adminSupabase: SupabaseClient,
    certificateId: string,
    verificationBaseUrl?: string,
  ): Promise<{ certificate: Certificate; pdf: Uint8Array; filename: string }> {
    const { data: cert, error } = await adminSupabase
      .from('certificates')
      .select(CERTIFICATE_SELECT_COLUMNS)
      .eq('id', certificateId)
      .maybeSingle<Certificate>();

    if (error) {
      throw new AppError(
        'Failed to load certificate record',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!cert) {
      throw notFound('Certificate not found');
    }

    const pdf = generateCertificatePdf({
      certificateCode: cert.certificate_code,
      studentFullName: cert.student_full_name,
      courseTitle: cert.course_title,
      completedAt: cert.completed_at,
      issuedAt: cert.issued_at,
      issuingAuthority: cert.issuing_authority,
      verificationBaseUrl,
    });

    return {
      certificate: cert,
      pdf,
      filename: `Hilton-zw-Certificate-${cert.certificate_code}.pdf`,
    };
  }

  async revokeCertificate(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    certificateId: string,
    reason?: string,
  ): Promise<Certificate> {
    const { data: existing, error } = await adminSupabase
      .from('certificates')
      .select(CERTIFICATE_SELECT_COLUMNS)
      .eq('id', certificateId)
      .maybeSingle<Certificate>();

    if (error) {
      throw new AppError(
        'Failed to locate certificate',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }
    if (!existing) {
      throw notFound('Certificate not found');
    }
    if (existing.status === 'revoked') {
      throw conflict('Certificate is already revoked');
    }

    const nowIso = this.nowProvider().toISOString();
    const { data: updated, error: updateError } = await adminSupabase
      .from('certificates')
      .update({
        status: 'revoked',
        revoked_at: nowIso,
        revoked_by: actor.id,
        revocation_reason: reason?.trim() || null,
      })
      .eq('id', certificateId)
      .select(CERTIFICATE_SELECT_COLUMNS)
      .single<Certificate>();

    if (updateError || !updated) {
      throw new AppError(
        'Failed to revoke certificate',
        'DATABASE_ERROR',
        500,
        updateError?.message,
      );
    }

    return updated;
  }

  /**
   * Public, privacy-preserving certificate verification by Certificate ID.
   * Never exposes student email, phone number, user ID, or private metadata.
   */
  async verifyCertificateByCode(
    adminSupabase: SupabaseClient,
    rawCode: string,
  ): Promise<CertificateVerificationResult> {
    const normalizedCode = rawCode.trim().toUpperCase();
    if (!normalizedCode || normalizedCode.length < 4 || normalizedCode.length > 64) {
      throw badRequest('Invalid certificate ID format');
    }

    const { data: cert, error } = await adminSupabase
      .from('certificates')
      .select(
        'certificate_code, student_full_name, course_title, completed_at, issued_at, issuing_authority, status, revoked_at',
      )
      .eq('certificate_code', normalizedCode)
      .maybeSingle<
        Pick<
          Certificate,
          | 'certificate_code'
          | 'student_full_name'
          | 'course_title'
          | 'completed_at'
          | 'issued_at'
          | 'issuing_authority'
          | 'status'
          | 'revoked_at'
        >
      >();

    if (error) {
      throw new AppError(
        'Failed to verify certificate',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!cert) {
      return {
        valid: false,
        status: 'not_found',
        certificate_code: normalizedCode,
      };
    }

    return {
      valid: cert.status === 'active',
      status: cert.status,
      certificate_code: cert.certificate_code,
      recipient_display_name: formatPrivacySafeRecipientName(
        cert.student_full_name,
      ),
      course_title: cert.course_title,
      completed_at: cert.completed_at,
      issued_at: cert.issued_at,
      issuing_authority: cert.issuing_authority,
      revoked_at: cert.revoked_at,
    };
  }
}
