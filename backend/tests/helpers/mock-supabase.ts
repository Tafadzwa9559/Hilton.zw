import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../src/types/env';
import type {
  AccountApprovalLog,
  AssessmentOption,
  AssessmentOptionLabel,
  AssessmentQuestion,
  AssessmentSettings,
  Certificate,
  Course,
  CourseModule,
  Enrollment,
  Lesson,
  LessonAssessment,
  LessonProgress,
  Profile,
  StudentAssessmentAnswer,
  StudentAssessmentAttempt,
  StudentDeletionLog,
  TelegramAccess,
  VideoSession,
} from '../../src/types';
import type { SupabaseClientFactory } from '../../src/config/supabase';

// Generate a real ephemeral RSA-2048 keypair once per test process for authentic
// Web Crypto RS256 Mux JWT signing & cryptographic verification in Vitest.
const testRsaKeyPair = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

export const TEST_MUX_PUBLIC_KEY_PEM = testRsaKeyPair.publicKey;
export const TEST_MUX_PRIVATE_KEY_BASE64 = Buffer.from(
  testRsaKeyPair.privateKey,
  'utf8',
).toString('base64');

export interface MuxWebhookEventRow {
  event_id: string;
  event_type: string;
  mux_asset_id: string | null;
  mux_upload_id: string | null;
  lesson_id: string | null;
  processed_at: string;
}

export interface MockDatabase {
  profiles: Profile[];
  account_approval_logs: AccountApprovalLog[];
  student_deletion_logs: StudentDeletionLog[];
  certificates: Certificate[];
  assessment_settings: AssessmentSettings[];
  lesson_assessments: LessonAssessment[];
  assessment_questions: AssessmentQuestion[];
  assessment_options: AssessmentOption[];
  student_assessment_attempts: StudentAssessmentAttempt[];
  student_assessment_answers: StudentAssessmentAnswer[];
  courses: Course[];
  modules: CourseModule[];
  lessons: Lesson[];
  enrollments: Enrollment[];
  lesson_progress: LessonProgress[];
  video_sessions: VideoSession[];
  telegram_access: TelegramAccess[];
  mux_webhook_events: MuxWebhookEventRow[];
}

export type TableName = keyof MockDatabase;

export function createTestEnv(overrides: Partial<Env> = {}): Env {
  return {
    ENVIRONMENT: 'test',
    SUPABASE_URL: 'https://test-project.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
    SUPABASE_SECRET_KEY: 'sb_secret_test_key',
    MUX_TOKEN_ID: 'mux-token-id-test',
    MUX_TOKEN_SECRET: 'mux-token-secret-test',
    MUX_SIGNING_KEY_ID: 'mux-signing-key-id-test',
    MUX_SIGNING_PRIVATE_KEY: TEST_MUX_PRIVATE_KEY_BASE64,
    MUX_WEBHOOK_SECRET: 'mux-webhook-signing-secret-test',
    MUX_PLAYBACK_TOKEN_TTL_SECONDS: '900',
    TELEGRAM_BOT_TOKEN: '123456:TEST_TELEGRAM_BOT_TOKEN',
    TELEGRAM_CHANNEL_ID: '-1001234567890',
    TELEGRAM_WEBHOOK_SECRET: 'super-secret-telegram-webhook-token',
    FRONTEND_URL: 'https://hilton.zw',
    LOCAL_DEV_ORIGIN: 'http://localhost:5173',
    TELEGRAM_INVITE_TTL_HOURS: '24',
    MIN_LESSON_COMPLETION_PERCENT: '90',
    ...overrides,
  };
}

export const IDS = {
  student1: '11111111-1111-4111-8111-111111111111',
  student2: '22222222-2222-4222-8222-222222222222',
  admin1: '33333333-3333-4333-8333-333333333333',
  superAdmin1: '33333333-3333-4333-8333-333333333339',
  course1: '44444444-4444-4444-8444-444444444444',
  courseDraft: '55555555-5555-4555-8555-555555555555',
  module1: '88888888-8888-4888-8888-888888888881',
  lesson1: '66666666-6666-4666-8666-666666666661',
  lesson2: '66666666-6666-4666-8666-666666666662',
  lesson3: '66666666-6666-4666-8666-666666666663',
  enrollment1: '77777777-7777-4777-8777-777777777771',
} as const;

export function seedPublishedAssessmentForLesson(
  db: MockDatabase,
  lessonId: string,
  title: string,
): { assessmentId: string; correctOptionByQuestionId: Record<string, string>; wrongOptionByQuestionId: Record<string, string> } {
  const now = '2026-12-23T10:00:00.000Z';
  const assessmentId = crypto.randomUUID();
  db.lesson_assessments.push({
    id: assessmentId,
    lesson_id: lessonId,
    title: `${title} — Assessment`,
    instructions: 'Answer all 10 questions carefully to pass.',
    pass_percentage: null,
    published: true,
    published_at: now,
    created_at: now,
    updated_at: now,
  });

  const labels: AssessmentOptionLabel[] = ['A', 'B', 'C', 'D'];
  const correctOptionByQuestionId: Record<string, string> = {};
  const wrongOptionByQuestionId: Record<string, string> = {};

  for (let n = 1; n <= 10; n++) {
    const qId = crypto.randomUUID();
    db.assessment_questions.push({
      id: qId,
      assessment_id: assessmentId,
      question_number: n,
      question_text: `${title} — Question ${n}: Which Forex principle applies here?`,
      explanation: `Explanation for Question ${n} of ${title}.`,
      created_at: now,
      updated_at: now,
    });

    for (const label of labels) {
      const optId = crypto.randomUUID();
      const isCorrect = label === 'B';
      db.assessment_options.push({
        id: optId,
        question_id: qId,
        option_label: label,
        option_text: `Option ${label} for Q${n}`,
        is_correct: isCorrect,
        created_at: now,
      });
      if (isCorrect) correctOptionByQuestionId[qId] = optId;
      else if (label === 'A') wrongOptionByQuestionId[qId] = optId;
    }
  }

  return { assessmentId, correctOptionByQuestionId, wrongOptionByQuestionId };
}

export function createSeededDatabase(): MockDatabase {
  const now = '2026-12-23T10:00:00.000Z';

  const db: MockDatabase = {
    profiles: [
      {
        id: IDS.student1,
        full_name: 'Tendai Moyo',
        email: 'tendai@example.co.zw',
        phone_number: '+263 77 412 8890',
        role: 'student',
        account_status: 'approved',
        email_verified: true,
        email_verified_at: now,
        approved_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: IDS.student2,
        full_name: 'Rudo Chikwanda',
        email: 'rudo@example.co.zw',
        phone_number: '+263 71 290 4412',
        role: 'student',
        account_status: 'approved',
        email_verified: true,
        email_verified_at: now,
        approved_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: IDS.admin1,
        full_name: 'Hilton Admin',
        email: 'admin@hilton.zw',
        phone_number: '+263 77 000 0001',
        role: 'admin',
        account_status: 'approved',
        email_verified: true,
        email_verified_at: now,
        approved_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    account_approval_logs: [],
    student_deletion_logs: [],
    certificates: [],
    assessment_settings: [
      {
        id: 1,
        default_pass_percentage: 70,
        required_question_count: 10,
        required_video_completion_percent: 90,
        allow_unlimited_attempts: true,
        updated_by: null,
        updated_at: now,
      },
    ],
    lesson_assessments: [],
    assessment_questions: [],
    assessment_options: [],
    student_assessment_attempts: [],
    student_assessment_answers: [],
    courses: [
      {
        id: IDS.course1,
        title: 'Forex Trading Foundations',
        description: 'Structured initial Hilton.zw Forex course.',
        thumbnail_url: null,
        published: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: IDS.courseDraft,
        title: 'Unpublished Draft Course',
        description: 'Hidden from students.',
        thumbnail_url: null,
        published: false,
        created_at: now,
        updated_at: now,
      },
    ],
    modules: [
      {
        id: IDS.module1,
        course_id: IDS.course1,
        title: 'Module 1: Forex Basics',
        description: 'Core currency market fundamentals.',
        sequence_number: 1,
        created_at: now,
        updated_at: now,
      },
    ],
    lessons: [
      {
        id: IDS.lesson1,
        course_id: IDS.course1,
        module_id: IDS.module1,
        title: 'Lesson 1: Welcome',
        description: 'Welcome lesson description.',
        video_id: 'mux-asset-1',
        mux_upload_id: 'mux-upload-1',
        mux_asset_id: 'mux-asset-1',
        mux_playback_id: 'mux-signed-playback-1',
        video_status: 'ready',
        video_error_message: null,
        video_aspect_ratio: '16:9',
        duration_seconds: 100,
        sequence_number: 1,
        published: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: IDS.lesson2,
        course_id: IDS.course1,
        module_id: IDS.module1,
        title: 'Lesson 2: Systems',
        description: 'Second lesson description.',
        video_id: 'mux-asset-2',
        mux_upload_id: 'mux-upload-2',
        mux_asset_id: 'mux-asset-2',
        mux_playback_id: 'mux-signed-playback-2',
        video_status: 'ready',
        video_error_message: null,
        video_aspect_ratio: '16:9',
        duration_seconds: 100,
        sequence_number: 2,
        published: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: IDS.lesson3,
        course_id: IDS.course1,
        module_id: IDS.module1,
        title: 'Lesson 3: Finale',
        description: 'Final lesson description.',
        video_id: 'mux-asset-3',
        mux_upload_id: 'mux-upload-3',
        mux_asset_id: 'mux-asset-3',
        mux_playback_id: 'mux-signed-playback-3',
        video_status: 'ready',
        video_error_message: null,
        video_aspect_ratio: '16:9',
        duration_seconds: 100,
        sequence_number: 3,
        published: true,
        created_at: now,
        updated_at: now,
      },
    ],
    enrollments: [
      {
        id: IDS.enrollment1,
        student_id: IDS.student1,
        course_id: IDS.course1,
        status: 'active',
        enrolled_at: now,
        completed_at: null,
      },
    ],
    lesson_progress: [],
    video_sessions: [],
    telegram_access: [],
    mux_webhook_events: [],
  };

  seedPublishedAssessmentForLesson(db, IDS.lesson1, 'Lesson 1: Welcome');
  seedPublishedAssessmentForLesson(db, IDS.lesson2, 'Lesson 2: Systems');
  seedPublishedAssessmentForLesson(db, IDS.lesson3, 'Lesson 3: Finale');

  return db;
}

class MockQueryBuilder {
  private filters: Array<(row: Record<string, unknown>) => boolean> = [];
  private orderByField: string | null = null;
  private orderAsc = true;
  private limitCount: number | null = null;
  private operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: Record<string, unknown> | Record<string, unknown>[] | null = null;
  private onConflictCols: string[] = [];
  private expectSingle = false;
  private expectMaybeSingle = false;

  constructor(
    private readonly db: MockDatabase,
    private readonly table: TableName,
  ) {}

  select(_columns?: string) {
    return this;
  }

  insert(values: Record<string, unknown> | Record<string, unknown>[]) {
    this.operation = 'insert';
    this.payload = values;
    return this;
  }

  update(values: Record<string, unknown>) {
    this.operation = 'update';
    this.payload = values;
    return this;
  }

  upsert(values: Record<string, unknown>, options?: { onConflict?: string }) {
    this.operation = 'upsert';
    this.payload = values;
    this.onConflictCols = (options?.onConflict ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return this;
  }

  delete() {
    this.operation = 'delete';
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  lte(field: string, value: number) {
    this.filters.push((row) => Number(row[field]) <= value);
    return this;
  }

  in(field: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[field]));
    return this;
  }

  order(field: string, opts?: { ascending?: boolean }) {
    this.orderByField = field;
    this.orderAsc = opts?.ascending ?? true;
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  returns<T>() {
    return this as unknown as Promise<{ data: T | null; error: null }>;
  }

  single<T>() {
    this.expectSingle = true;
    return this.execute() as unknown as Promise<{
      data: T | null;
      error: { message: string; code?: string } | null;
    }>;
  }

  maybeSingle<T>() {
    this.expectMaybeSingle = true;
    return this.execute() as unknown as Promise<{
      data: T | null;
      error: { message: string; code?: string } | null;
    }>;
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: unknown; error: { message: string; code?: string } | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }> {
    const rows = this.db[this.table] as unknown as Record<string, unknown>[];
    const nowIso = new Date().toISOString();

    if (this.operation === 'insert') {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload!];
      // Enforce unique (student_id, course_id) and unique certificate_code on certificates
      if (this.table === 'certificates') {
        for (const item of items) {
          const dupStudentCourse = rows.find(
            (r) =>
              r.student_id === item.student_id && r.course_id === item.course_id,
          );
          const dupCode = rows.find(
            (r) => r.certificate_code === item.certificate_code,
          );
          if (dupStudentCourse || dupCode) {
            return {
              data: null,
              error: {
                message:
                  'duplicate key value violates unique constraint "certificates_unique_student_course"',
                code: '23505',
              },
            };
          }
        }
      }
      const inserted = items.map((item) => {
        const record: Record<string, unknown> = {
          id: item.id ?? crypto.randomUUID(),
          created_at: item.created_at ?? nowIso,
          updated_at: item.updated_at ?? nowIso,
          enrolled_at: item.enrolled_at ?? nowIso,
          ...item,
        };
        rows.push(record);
        return { ...record };
      });
      return this.formatResult(inserted);
    }

    if (this.operation === 'upsert') {
      const item = this.payload as Record<string, unknown>;
      // Enforce PostgreSQL partial unique index `profiles_single_super_admin_idx`
      if (this.table === 'profiles' && item.role === 'super_admin') {
        const anotherSuperAdmin = rows.find(
          (row) => row.role === 'super_admin' && row.id !== item.id,
        );
        if (anotherSuperAdmin) {
          return {
            data: null,
            error: {
              message:
                'duplicate key value violates unique constraint "profiles_single_super_admin_idx"',
              code: '23505',
            },
          };
        }
      }
      const existing = rows.find((row) =>
        this.onConflictCols.every((col) => row[col] === item[col]),
      );
      if (existing) {
        Object.assign(existing, item, { updated_at: nowIso });
        return this.formatResult([{ ...existing }]);
      }
      const created: Record<string, unknown> = {
        id: item.id ?? crypto.randomUUID(),
        created_at: nowIso,
        updated_at: nowIso,
        processed_at: nowIso,
        ...item,
      };
      rows.push(created);
      return this.formatResult([{ ...created }]);
    }

    const matched = rows.filter((row) => this.filters.every((fn) => fn(row)));

    if (this.operation === 'update') {
      const patch = this.payload as Record<string, unknown>;
      for (const row of matched) {
        Object.assign(row, patch, { updated_at: nowIso });
      }
      return this.formatResult(matched.map((r) => ({ ...r })));
    }

    if (this.operation === 'delete') {
      const deleted = matched.map((r) => ({ ...r }));
      for (const row of matched) {
        const idx = rows.indexOf(row);
        if (idx >= 0) rows.splice(idx, 1);
      }
      return this.formatResult(deleted);
    }

    let result = matched.map((r) => ({ ...r }));
    if (this.orderByField) {
      const field = this.orderByField;
      result.sort((a, b) => {
        const av = a[field];
        const bv = b[field];
        if (av === bv) return 0;
        if (av === undefined || av === null) return 1;
        if (bv === undefined || bv === null) return -1;
        const cmp = av < bv ? -1 : 1;
        return this.orderAsc ? cmp : -cmp;
      });
    }
    if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }

    return this.formatResult(result);
  }

  private formatResult(items: Record<string, unknown>[]) {
    if (this.expectSingle) {
      if (items.length === 0) {
        return { data: null, error: { message: 'Row not found', code: 'PGRST116' } };
      }
      return { data: items[0], error: null };
    }
    if (this.expectMaybeSingle) {
      return { data: items[0] ?? null, error: null };
    }
    return { data: items, error: null };
  }
}

export function createMockSupabaseFactory(
  db: MockDatabase,
  tokenMap: Record<
    string,
    { id: string; email: string; email_confirmed_at?: string | null }
  >,
): SupabaseClientFactory {
  const buildClient = (): SupabaseClient => {
    const mock = {
      auth: {
        async getUser(token: string) {
          const user = tokenMap[token];
          if (!user) {
            return { data: { user: null }, error: { message: 'Invalid JWT' } };
          }
          return {
            data: {
              user: {
                email_confirmed_at: '2026-12-23T10:00:00.000Z',
                ...user,
              },
            },
            error: null,
          };
        },
        admin: {
          async createUser(params: {
            email: string;
            password: string;
            email_confirm?: boolean;
            user_metadata?: Record<string, unknown>;
          }) {
            const exists = db.profiles.some(
              (p) => p.email.toLowerCase() === params.email.toLowerCase(),
            );
            if (exists) {
              return {
                data: { user: null },
                error: { message: 'User already registered' },
              };
            }
            const id = crypto.randomUUID();
            return {
              data: {
                user: {
                  id,
                  email: params.email,
                  user_metadata: params.user_metadata ?? {},
                  created_at: new Date().toISOString(),
                },
              },
              error: null,
            };
          },
          async deleteUser(_userId: string) {
            return { data: {}, error: null };
          },
          async getUserById(userId: string) {
            const prof = db.profiles.find((p) => p.id === userId);
            if (!prof) return { data: { user: null }, error: null };
            return {
              data: {
                user: {
                  id: prof.id,
                  email: prof.email,
                  last_sign_in_at: '2026-12-23T12:30:00.000Z',
                },
              },
              error: null,
            };
          },
          async updateUserById(_userId: string, _attrs: Record<string, unknown>) {
            return { data: {}, error: null };
          },
        },
      },
      from(table: TableName) {
        return new MockQueryBuilder(db, table);
      },
      async rpc(fnName: string, params: Record<string, unknown>) {
        if (fnName === 'reorder_course_lessons') {
          const courseId = params.p_course_id as string;
          const lessonIds = params.p_lesson_ids as string[];
          const courseLessons = db.lessons.filter((l) => l.course_id === courseId);
          if (courseLessons.length !== lessonIds.length) {
            return {
              data: null,
              error: { message: 'Lesson reorder list must include every lesson in the course' },
            };
          }
          lessonIds.forEach((id, index) => {
            const found = courseLessons.find((l) => l.id === id);
            if (found) found.sequence_number = index + 1;
          });
          return { data: null, error: null };
        }
        return { data: null, error: { message: `Unknown RPC ${fnName}` } };
      },
    };
    return mock as unknown as SupabaseClient;
  };

  return {
    createUserClient: () => buildClient(),
    createAdminClient: () => buildClient(),
  };
}
