/**
 * Hilton.zw OpenAPI 3.1.0 Specification — Single Source of Truth.
 * Served dynamically at GET /openapi.json and rendered via Swagger UI at GET /docs.
 */
export function buildOpenApiSpec(serverUrl?: string) {
  const errorResponses = {
    '400': {
      description: 'Bad Request / Validation Error',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    },
    '401': {
      description: 'Unauthorized — Missing, invalid, or expired Bearer JWT',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    },
    '403': {
      description: 'Forbidden — Insufficient role, enrolment required, or lesson locked',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    },
    '404': {
      description: 'Resource not found',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    },
    '500': {
      description: 'Internal server error',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    },
  };

  const successEnvelope = (dataSchema: Record<string, unknown>, description = 'Success') => ({
    description,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['success', 'message', 'data'],
          properties: {
            success: { type: 'boolean', enum: [true] },
            message: { type: 'string' },
            data: dataSchema,
          },
        },
      },
    },
  });

  const bearerAuth = [{ BearerAuth: [] }];

  return {
    openapi: '3.1.0',
    info: {
      title: 'Hilton.zw Forex Trading Education API',
      version: '1.0.0',
      description:
        'REST API for the Hilton.zw Forex Trading Education Platform. Developed by MOrdec Solutions (MOrdec Software Dev Team). Protected routes require a valid Supabase Auth JWT in the Authorization Bearer header.',
    },
    servers: [
      ...(serverUrl ? [{ url: serverUrl, description: 'Current server' }] : []),
      { url: 'http://localhost:8787', description: 'Local Wrangler development server' },
    ],
    tags: [
      { name: 'Health', description: 'Service availability checks' },
      { name: 'Public', description: 'Unauthenticated public course catalog' },
      { name: 'Profile', description: 'Authenticated user profile management' },
      { name: 'Courses', description: 'Student course browsing, enrolment, and progress' },
      { name: 'Lessons', description: 'Sequentially gated lesson access and signed video playback' },
      { name: 'Progress', description: 'Server-validated video playback session tracking' },
      { name: 'Telegram', description: 'Post-completion private Telegram channel access' },
      { name: 'Webhooks', description: 'Telegram Bot API webhook listener' },
      { name: 'Admin', description: 'Administrator-only student, course, lesson, video, and Telegram management' },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Supabase Auth access token (JWT)',
        },
        TelegramWebhookSecret: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Telegram-Bot-Api-Secret-Token',
          description: 'Secret token configured with Telegram setWebhook',
        },
        MuxWebhookSignature: {
          type: 'apiKey',
          in: 'header',
          name: 'Mux-Signature',
          description: 'HMAC-SHA256 Mux webhook signature header (t=<unix>,v1=<hex>)',
        },
        SetupSecret: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Setup-Secret',
          description: 'One-time Cloudflare Worker secret (SUPER_ADMIN_SETUP_SECRET) for initial Super Admin creation',
        },
      },
      parameters: {
        CourseId: {
          name: 'courseId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        LessonId: {
          name: 'lessonId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        StudentId: {
          name: 'studentId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        VideoId: {
          name: 'videoId',
          in: 'path',
          required: true,
          schema: { type: 'string' },
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['success', 'message', 'error'],
          properties: {
            success: { type: 'boolean', enum: [false] },
            message: { type: 'string' },
            error: {
              type: 'object',
              required: ['code'],
              properties: {
                code: {
                  type: 'string',
                  enum: [
                    'BAD_REQUEST',
                    'VALIDATION_ERROR',
                    'UNAUTHORIZED',
                    'FORBIDDEN',
                    'EMAIL_NOT_VERIFIED',
                    'ACCOUNT_PENDING_APPROVAL',
                    'ACCOUNT_REJECTED',
                    'ACCOUNT_SUSPENDED',
                    'ACCOUNT_DELETED',
                    'NOT_FOUND',
                    'CONFLICT',
                    'LESSON_LOCKED',
                    'ENROLLMENT_REQUIRED',
                    'PROGRESS_THRESHOLD_NOT_MET',
                    'INVALID_SESSION',
                    'INVALID_WEBHOOK_SECRET',
                    'CONFIGURATION_ERROR',
                    'EXTERNAL_SERVICE_ERROR',
                    'INTERNAL_ERROR',
                  ],
                },
                details: {},
              },
            },
          },
        },
        Profile: {
          type: 'object',
          required: ['id', 'full_name', 'email', 'phone_number', 'role', 'created_at', 'updated_at'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            full_name: { type: 'string' },
            email: { type: 'string', format: 'email' },
            phone_number: { type: ['string', 'null'] },
            role: { type: 'string', enum: ['student', 'admin', 'super_admin'] },
            account_status: {
              type: 'string',
              enum: ['pending_verification', 'pending_approval', 'approved', 'rejected', 'suspended'],
            },
            email_verified: { type: 'boolean' },
            email_verified_at: { type: ['string', 'null'], format: 'date-time' },
            approved_by: { type: ['string', 'null'], format: 'uuid' },
            approved_at: { type: ['string', 'null'], format: 'date-time' },
            status_updated_at: { type: ['string', 'null'], format: 'date-time' },
            status_reason: { type: ['string', 'null'] },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        AccountApprovalLog: {
          type: 'object',
          required: ['id', 'target_user_id', 'actor_user_id', 'previous_status', 'new_status', 'created_at'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            target_user_id: { type: 'string', format: 'uuid' },
            actor_user_id: { type: 'string', format: 'uuid' },
            actor_name: { type: 'string' },
            actor_email: { type: 'string' },
            previous_status: {
              type: 'string',
              enum: ['pending_verification', 'pending_approval', 'approved', 'rejected', 'suspended'],
            },
            new_status: {
              type: 'string',
              enum: ['pending_verification', 'pending_approval', 'approved', 'rejected', 'suspended'],
            },
            reason: { type: ['string', 'null'] },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
        AdminStudentSummary: {
          allOf: [
            { $ref: '#/components/schemas/Profile' },
            {
              type: 'object',
              properties: {
                course_id: { type: ['string', 'null'], format: 'uuid' },
                enrollment_status: { type: ['string', 'null'], enum: ['active', 'completed', 'suspended', null] },
                completed_lessons: { type: 'integer' },
                total_lessons: { type: 'integer' },
                progress_percentage: { type: 'number' },
                telegram_status: {
                  type: 'string',
                  enum: ['locked', 'pending', 'issued', 'joined', 'expired', 'revoked', 'failed'],
                },
                last_watched_at: { type: ['string', 'null'], format: 'date-time' },
              },
            },
          ],
        },
        Course: {
          type: 'object',
          required: ['id', 'title', 'description', 'thumbnail_url', 'published', 'created_at', 'updated_at'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            description: { type: 'string' },
            thumbnail_url: { type: ['string', 'null'] },
            published: { type: 'boolean' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        Lesson: {
          type: 'object',
          required: [
            'id',
            'course_id',
            'title',
            'description',
            'video_id',
            'duration_seconds',
            'sequence_number',
            'published',
            'created_at',
            'updated_at',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            course_id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            description: { type: 'string' },
            video_id: { type: ['string', 'null'] },
            duration_seconds: { type: 'integer' },
            sequence_number: { type: 'integer' },
            published: { type: 'boolean' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        StudentLessonView: {
          type: 'object',
          required: [
            'id',
            'course_id',
            'title',
            'description',
            'duration_seconds',
            'sequence_number',
            'status',
            'progress_percentage',
            'watched_seconds',
            'completed',
            'completed_at',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            course_id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            description: { type: ['string', 'null'] },
            duration_seconds: { type: 'integer' },
            sequence_number: { type: 'integer' },
            status: { type: 'string', enum: ['completed', 'unlocked', 'locked'] },
            progress_percentage: { type: 'number' },
            watched_seconds: { type: 'integer' },
            completed: { type: 'boolean' },
            completed_at: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        Enrollment: {
          type: 'object',
          required: ['id', 'student_id', 'course_id', 'status', 'enrolled_at', 'completed_at'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            student_id: { type: 'string', format: 'uuid' },
            course_id: { type: 'string', format: 'uuid' },
            status: { type: 'string', enum: ['active', 'completed', 'suspended'] },
            enrolled_at: { type: 'string', format: 'date-time' },
            completed_at: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        CourseProgressSummary: {
          type: 'object',
          required: [
            'course_id',
            'enrollment_status',
            'total_lessons',
            'completed_lessons',
            'progress_percentage',
            'next_lesson_id',
            'course_completed',
            'completed_at',
          ],
          properties: {
            course_id: { type: 'string', format: 'uuid' },
            enrollment_status: { type: ['string', 'null'], enum: ['active', 'completed', 'suspended', null] },
            total_lessons: { type: 'integer' },
            completed_lessons: { type: 'integer' },
            progress_percentage: { type: 'number' },
            next_lesson_id: { type: ['string', 'null'], format: 'uuid' },
            course_completed: { type: 'boolean' },
            completed_at: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        AuthorizedPlaybackInfo: {
          type: 'object',
          required: ['provider', 'video_id', 'signed', 'playback_url', 'iframe_url', 'thumbnail_url', 'expires_at'],
          properties: {
            provider: { type: 'string', enum: ['cloudflare_stream'] },
            video_id: { type: 'string' },
            signed: { type: 'boolean' },
            playback_url: { type: 'string', format: 'uri' },
            iframe_url: { type: 'string', format: 'uri' },
            thumbnail_url: { type: 'string', format: 'uri' },
            expires_at: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        TelegramAccess: {
          type: 'object',
          required: [
            'id',
            'student_id',
            'course_id',
            'telegram_user_id',
            'invitation_link',
            'invitation_status',
            'granted_at',
            'expires_at',
            'joined_at',
            'revoked_at',
            'created_at',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            student_id: { type: 'string', format: 'uuid' },
            course_id: { type: 'string', format: 'uuid' },
            telegram_user_id: { type: ['integer', 'null'] },
            invitation_link: { type: ['string', 'null'], format: 'uri' },
            invitation_status: {
              type: 'string',
              enum: ['pending', 'issued', 'joined', 'expired', 'revoked', 'failed'],
            },
            granted_at: { type: ['string', 'null'], format: 'date-time' },
            expires_at: { type: ['string', 'null'], format: 'date-time' },
            joined_at: { type: ['string', 'null'], format: 'date-time' },
            revoked_at: { type: ['string', 'null'], format: 'date-time' },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          tags: ['Health'],
          summary: 'API health check',
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                status: { type: 'string', example: 'ok' },
                service: { type: 'string', example: 'hilton-zw-api' },
                environment: { type: 'string' },
                timestamp: { type: 'string', format: 'date-time' },
              },
            }),
          },
        },
      },
      '/api/health/supabase': {
        get: {
          tags: ['Health'],
          summary: 'Verify backend connectivity to Supabase PostgreSQL',
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                connected: { type: 'boolean' },
                publishable_key_configured: { type: 'boolean' },
                secret_key_configured: { type: 'boolean' },
                timestamp: { type: 'string', format: 'date-time' },
              },
            }),
            '503': {
              description: 'Supabase credentials missing or database unreachable',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/public/course': {
        get: {
          tags: ['Public'],
          summary: 'Get public Forex course overview and lesson titles',
          responses: {
            '200': successEnvelope({
              type: ['object', 'null'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                title: { type: 'string' },
                description: { type: 'string' },
                thumbnail_url: { type: ['string', 'null'] },
                lesson_count: { type: 'integer' },
                lessons: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', format: 'uuid' },
                      title: { type: 'string' },
                      sequence_number: { type: 'integer' },
                      duration_seconds: { type: 'integer' },
                    },
                  },
                },
              },
            }),
            '500': errorResponses['500'],
          },
        },
      },
      '/api/profile': {
        get: {
          tags: ['Profile'],
          summary: 'Get authenticated user profile',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Profile' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
        patch: {
          tags: ['Profile'],
          summary: 'Update permitted student profile fields (full_name, phone_number)',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    full_name: { type: 'string', minLength: 2, maxLength: 120 },
                    phone_number: { type: ['string', 'null'] },
                  },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Profile' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
          },
        },
      },
      '/api/courses': {
        get: {
          tags: ['Courses'],
          summary: 'List published courses',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Course' } }),
            '401': errorResponses['401'],
          },
        },
      },
      '/api/courses/{courseId}': {
        get: {
          tags: ['Courses'],
          summary: 'Get a single published course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Course' }),
            '401': errorResponses['401'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/courses/{courseId}/enrollment': {
        get: {
          tags: ['Courses'],
          summary: 'Get authenticated student enrolment for a course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({
              oneOf: [{ $ref: '#/components/schemas/Enrollment' }, { type: 'null' }],
            }),
            '401': errorResponses['401'],
            '404': errorResponses['404'],
          },
        },
        post: {
          tags: ['Courses'],
          summary: 'Idempotently enrol authenticated student in a published course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Enrollment' }, 'Already enrolled'),
            '201': successEnvelope({ $ref: '#/components/schemas/Enrollment' }, 'Enrolled'),
            '401': errorResponses['401'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/courses/{courseId}/lessons': {
        get: {
          tags: ['Courses'],
          summary: 'List sequential lessons for an enrolled student with backend-computed lock states',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({
              type: 'array',
              items: { $ref: '#/components/schemas/StudentLessonView' },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/courses/{courseId}/progress': {
        get: {
          tags: ['Courses'],
          summary: 'Get course progress summary for the authenticated student',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/CourseProgressSummary' }),
            '401': errorResponses['401'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/lessons/{lessonId}': {
        get: {
          tags: ['Lessons'],
          summary: 'Get lesson details if sequentially unlocked for the student',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/lessons/{lessonId}/playback': {
        get: {
          tags: ['Lessons'],
          summary: 'Generate signed Cloudflare Stream playback URLs for an authorized lesson',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                lesson_id: { type: 'string', format: 'uuid' },
                course_id: { type: 'string', format: 'uuid' },
                duration_seconds: { type: 'integer' },
                playback: { $ref: '#/components/schemas/AuthorizedPlaybackInfo' },
              },
            }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/progress/start': {
        post: {
          tags: ['Progress'],
          summary: 'Start a tracked playback session for an authorized lesson',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['lesson_id'],
                  properties: { lesson_id: { type: 'string', format: 'uuid' } },
                },
              },
            },
          },
          responses: {
            '201': successEnvelope({
              type: 'object',
              properties: {
                session_id: { type: 'string', format: 'uuid' },
                session_token: { type: 'string' },
                lesson_id: { type: 'string', format: 'uuid' },
                duration_seconds: { type: 'integer' },
                watched_seconds: { type: 'integer' },
                progress_percentage: { type: 'number' },
                required_completion_percentage: { type: 'number' },
              },
            }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/progress/heartbeat': {
        post: {
          tags: ['Progress'],
          summary: 'Record server-timed playback heartbeat for an active video session',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['session_id', 'session_token'],
                  properties: {
                    session_id: { type: 'string', format: 'uuid' },
                    session_token: { type: 'string' },
                    current_time_seconds: { type: 'number', minimum: 0 },
                    playback_rate: { type: 'number', minimum: 0.25, maximum: 2 },
                  },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                session_id: { type: 'string', format: 'uuid' },
                lesson_id: { type: 'string', format: 'uuid' },
                credited_seconds: { type: 'integer' },
                watched_seconds: { type: 'integer' },
                duration_seconds: { type: 'integer' },
                progress_percentage: { type: 'number' },
                eligible_for_completion: { type: 'boolean' },
                required_completion_percentage: { type: 'number' },
              },
            }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/progress/complete': {
        post: {
          tags: ['Progress'],
          summary: 'Complete a lesson after server verifies >= 90% watched time; triggers course completion & Telegram invite on final lesson',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['lesson_id', 'session_id', 'session_token'],
                  properties: {
                    lesson_id: { type: 'string', format: 'uuid' },
                    session_id: { type: 'string', format: 'uuid' },
                    session_token: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/telegram/{courseId}': {
        get: {
          tags: ['Telegram'],
          summary: 'Get authenticated student Telegram community access status',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
          },
        },
      },
      '/api/telegram/provision': {
        post: {
          tags: ['Telegram'],
          summary: 'Provision or retry single-use private Telegram invite after verified course completion',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['course_id'],
                  properties: { course_id: { type: 'string', format: 'uuid' } },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/TelegramAccess' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/setup/super-admin/status': {
        get: {
          tags: ['Admin'],
          summary: 'Check whether one-time Super Admin initialization is enabled and still available',
          responses: {
            '200': successEnvelope({
              type: 'object',
              required: ['setup_enabled', 'super_admin_exists'],
              properties: {
                setup_enabled: { type: 'boolean' },
                super_admin_exists: { type: 'boolean' },
              },
            }),
            '500': errorResponses['500'],
          },
        },
      },
      '/api/setup/super-admin': {
        post: {
          tags: ['Admin'],
          summary: 'One-time server-side creation of the single initial Super Admin account',
          security: [{ SetupSecret: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['full_name', 'email', 'password'],
                  additionalProperties: false,
                  properties: {
                    full_name: { type: 'string', minLength: 2, maxLength: 120 },
                    email: { type: 'string', format: 'email' },
                    phone_number: { type: ['string', 'null'] },
                    password: {
                      type: 'string',
                      minLength: 12,
                      description: 'Minimum 12 chars with uppercase, lowercase, number, and symbol',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '201': successEnvelope({
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                full_name: { type: 'string' },
                email: { type: 'string', format: 'email' },
                phone_number: { type: ['string', 'null'] },
                role: { type: 'string', enum: ['super_admin'] },
                created_at: { type: 'string', format: 'date-time' },
                next_step: { type: 'string' },
              },
            }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '409': {
              description: 'Super Admin already exists or email already registered',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/webhooks/telegram': {
        post: {
          tags: ['Webhooks'],
          summary: 'Telegram Bot API webhook for chat_member join/leave tracking',
          security: [{ TelegramWebhookSecret: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                processed: { type: 'boolean' },
                action: { type: 'string' },
              },
            }),
            '401': errorResponses['401'],
          },
        },
      },
      '/api/webhooks/mux': {
        post: {
          tags: ['Webhooks'],
          summary: 'Verified Mux Video webhook (video.upload.asset_created, video.asset.ready, video.asset.errored)',
          security: [{ MuxWebhookSignature: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                processed: { type: 'boolean' },
                duplicate: { type: 'boolean' },
                event_id: { type: 'string' },
                event_type: { type: 'string' },
                lesson_id: { type: ['string', 'null'], format: 'uuid' },
                video_status: { type: 'string' },
              },
            }),
            '401': errorResponses['401'],
          },
        },
      },
      '/api/admin/overview': {
        get: {
          tags: ['Admin'],
          summary: 'Get administrator dashboard metrics and recent student registrations',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                total_students: { type: 'integer' },
                completed_courses: { type: 'integer' },
                currently_learning: { type: 'integer' },
                course_title: { type: ['string', 'null'] },
                course_id: { type: ['string', 'null'], format: 'uuid' },
                total_lessons: { type: 'integer' },
                recent_students: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/AdminStudentSummary' },
                },
              },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/students': {
        get: {
          tags: ['Admin'],
          summary: 'List all students with progress and Telegram access status',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({
              type: 'array',
              items: { $ref: '#/components/schemas/AdminStudentSummary' },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/students/{studentId}': {
        get: {
          tags: ['Admin'],
          summary: 'Get detailed profile, enrolments, and Telegram access for a student',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/StudentId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/students/{studentId}/progress': {
        get: {
          tags: ['Admin'],
          summary: 'Get lesson-by-lesson progress for a student',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/StudentId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/courses': {
        get: {
          tags: ['Admin'],
          summary: 'List all courses (published and draft)',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Course' } }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
        post: {
          tags: ['Admin'],
          summary: 'Create a course',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['title'],
                  properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                    thumbnail_url: { type: ['string', 'null'] },
                    published: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: {
            '201': successEnvelope({ $ref: '#/components/schemas/Course' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/courses/{courseId}': {
        put: {
          tags: ['Admin'],
          summary: 'Update course details',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                    thumbnail_url: { type: ['string', 'null'] },
                    published: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Course' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/courses/{courseId}/publish': {
        patch: {
          tags: ['Admin'],
          summary: 'Publish or unpublish a course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['published'],
                  properties: { published: { type: 'boolean' } },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Course' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/courses/{courseId}/lessons': {
        get: {
          tags: ['Admin'],
          summary: 'List all lessons (published & draft) in sequence for a course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Lesson' } }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/lessons': {
        post: {
          tags: ['Admin'],
          summary: 'Create a lesson',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['course_id', 'title', 'duration_seconds', 'sequence_number'],
                  properties: {
                    course_id: { type: 'string', format: 'uuid' },
                    title: { type: 'string' },
                    description: { type: 'string' },
                    video_id: { type: ['string', 'null'] },
                    duration_seconds: { type: 'integer', minimum: 1 },
                    sequence_number: { type: 'integer', minimum: 1 },
                    published: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: {
            '201': successEnvelope({ $ref: '#/components/schemas/Lesson' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/lessons/reorder': {
        post: {
          tags: ['Admin'],
          summary: 'Atomically reorder all lessons in a course',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['course_id', 'lesson_ids'],
                  properties: {
                    course_id: { type: 'string', format: 'uuid' },
                    lesson_ids: { type: 'array', items: { type: 'string', format: 'uuid' } },
                  },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Lesson' } }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/lessons/{lessonId}': {
        get: {
          tags: ['Admin'],
          summary: 'Admin lesson preview including signed Cloudflare Stream playback',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
        put: {
          tags: ['Admin'],
          summary: 'Update a lesson',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Lesson' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
        delete: {
          tags: ['Admin'],
          summary: 'Delete a lesson',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: { id: { type: 'string', format: 'uuid' }, deleted: { type: 'boolean' } },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/courses/{courseId}/modules': {
        get: {
          tags: ['Admin'],
          summary: 'List all modules in a course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '200': successEnvelope({ type: 'array', items: { type: 'object' } }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
        post: {
          tags: ['Admin'],
          summary: 'Create a module inside a course',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['title', 'sequence_number'],
                  properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                    sequence_number: { type: 'integer', minimum: 1 },
                  },
                },
              },
            },
          },
          responses: {
            '201': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/videos/upload': {
        post: {
          tags: ['Admin'],
          summary: 'Create a Mux Direct Upload URL with signed playback policy exclusively (Super Admin only)',
          security: bearerAuth,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['lesson_id'],
                  properties: {
                    lesson_id: { type: 'string', format: 'uuid' },
                    cors_origin: { type: 'string', format: 'uri' },
                  },
                },
              },
            },
          },
          responses: {
            '201': successEnvelope({
              type: 'object',
              properties: {
                upload_id: { type: 'string' },
                upload_url: { type: 'string', format: 'uri' },
                lesson_id: { type: 'string', format: 'uuid' },
                cors_origin: { type: 'string' },
                playback_policy: { type: 'string', enum: ['signed'] },
                video_status: { type: 'string' },
              },
            }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/videos/lessons/{lessonId}/sync': {
        post: {
          tags: ['Admin'],
          summary: 'Synchronize lesson video processing status directly from Mux Video API',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/videos/lessons/{lessonId}/cancel': {
        post: {
          tags: ['Admin'],
          summary: 'Cancel an in-progress Mux direct upload for a lesson (Super Admin only)',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Lesson' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/videos/lessons/{lessonId}': {
        delete: {
          tags: ['Admin'],
          summary: 'Delete the Mux video asset attached to a lesson (Super Admin only)',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/Lesson' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/videos/{videoId}': {
        get: {
          tags: ['Admin'],
          summary: 'Retrieve Mux asset metadata',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/VideoId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/accounts': {
        get: {
          tags: ['Admin'],
          summary: 'List all user accounts and approval counts (Super Admin only)',
          security: bearerAuth,
          parameters: [
            {
              name: 'status',
              in: 'query',
              schema: {
                type: 'string',
                enum: ['all', 'pending_verification', 'pending_approval', 'approved', 'rejected', 'suspended'],
              },
            },
            {
              name: 'search',
              in: 'query',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                accounts: { type: 'array', items: { $ref: '#/components/schemas/Profile' } },
                counts: { type: 'object' },
              },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/accounts/{userId}': {
        get: {
          tags: ['Admin'],
          summary: 'Get account profile and approval audit history (Super Admin only)',
          security: bearerAuth,
          parameters: [
            { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': successEnvelope({
              type: 'object',
              properties: {
                account: { $ref: '#/components/schemas/Profile' },
                approval_logs: { type: 'array', items: { $ref: '#/components/schemas/AccountApprovalLog' } },
              },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/accounts/{userId}/approve': {
        post: {
          tags: ['Admin'],
          summary: 'Approve a verified user account (Super Admin only)',
          security: bearerAuth,
          parameters: [
            { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            content: {
              'application/json': {
                schema: { type: 'object', properties: { reason: { type: 'string', maxLength: 500 } } },
              },
            },
          },
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/accounts/{userId}/reject': {
        post: {
          tags: ['Admin'],
          summary: 'Reject a user registration (Super Admin only)',
          security: bearerAuth,
          parameters: [
            { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            content: {
              'application/json': {
                schema: { type: 'object', properties: { reason: { type: 'string', maxLength: 500 } } },
              },
            },
          },
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/accounts/{userId}/suspend': {
        post: {
          tags: ['Admin'],
          summary: 'Suspend a user account and revoke platform access immediately (Super Admin only)',
          security: bearerAuth,
          parameters: [
            { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            content: {
              'application/json': {
                schema: { type: 'object', properties: { reason: { type: 'string', maxLength: 500 } } },
              },
            },
          },
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/accounts/{userId}/reactivate': {
        post: {
          tags: ['Admin'],
          summary: 'Reactivate a suspended or rejected account (Super Admin only)',
          security: bearerAuth,
          parameters: [
            { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            content: {
              'application/json': {
                schema: { type: 'object', properties: { reason: { type: 'string', maxLength: 500 } } },
              },
            },
          },
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/assessments/lessons/{lessonId}': {
        get: {
          tags: ['Assessments'],
          summary: 'Get student assessment status and attempt summary (never reveals answers)',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/assessments/lessons/{lessonId}/start': {
        post: {
          tags: ['Assessments'],
          summary: 'Start a 10-question assessment attempt after completing the lesson video',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: {
            '201': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/assessments/attempts/{attemptId}/submit': {
        post: {
          tags: ['Assessments'],
          summary: 'Submit all 10 assessment answers for authoritative server-side marking',
          security: bearerAuth,
          parameters: [
            { name: 'attemptId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '409': errorResponses['400'],
          },
        },
      },
      '/api/assessments/attempts/{attemptId}': {
        get: {
          tags: ['Assessments'],
          summary: 'Retrieve graded results and explanations for a student own submitted attempt',
          security: bearerAuth,
          parameters: [
            { name: 'attemptId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/assessments/settings': {
        get: {
          tags: ['Admin'],
          summary: 'Retrieve global assessment settings (pass mark & video completion threshold)',
          security: bearerAuth,
          responses: { '200': successEnvelope({ type: 'object' }) },
        },
        put: {
          tags: ['Admin'],
          summary: 'Update global assessment pass mark and rules (Super Admin only)',
          security: bearerAuth,
          responses: { '200': successEnvelope({ type: 'object' }) },
        },
      },
      '/api/admin/assessments/analytics': {
        get: {
          tags: ['Admin'],
          summary: 'Retrieve student, lesson, and per-question assessment performance analytics',
          security: bearerAuth,
          responses: { '200': successEnvelope({ type: 'object' }) },
        },
      },
      '/api/admin/assessments/lessons/{lessonId}': {
        get: {
          tags: ['Admin'],
          summary: 'Retrieve full lesson assessment with questions, correct answers, and explanations',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: { '200': successEnvelope({ type: 'object' }) },
        },
        put: {
          tags: ['Admin'],
          summary: 'Create or update lesson assessment metadata',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: { '200': successEnvelope({ type: 'object' }) },
        },
      },
      '/api/admin/assessments/lessons/{lessonId}/questions': {
        post: {
          tags: ['Admin'],
          summary: 'Add a validated 4-option single-correct question to a lesson assessment',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: { '201': successEnvelope({ type: 'object' }) },
        },
      },
      '/api/admin/assessments/lessons/{lessonId}/publish': {
        patch: {
          tags: ['Admin'],
          summary: 'Publish or unpublish a lesson assessment (enforces 10 valid questions)',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/LessonId' }],
          responses: { '200': successEnvelope({ type: 'object' }) },
        },
      },
      '/api/certificates': {
        get: {
          tags: ['Certificates'],
          summary: 'List earned completion certificates for the authenticated student',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({ type: 'array', items: { type: 'object' } }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/certificates/courses/{courseId}/issue': {
        post: {
          tags: ['Certificates'],
          summary: 'Idempotently issue or retrieve a completion certificate after backend-verified course completion',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/CourseId' }],
          responses: {
            '201': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/certificates/{certificateId}/download': {
        get: {
          tags: ['Certificates'],
          summary: 'Download student completion certificate as PDF',
          security: bearerAuth,
          parameters: [
            { name: 'certificateId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': { description: 'PDF binary stream', content: { 'application/pdf': {} } },
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/public/certificates/verify/{code}': {
        get: {
          tags: ['Public'],
          summary: 'Verify certificate authenticity by Certificate ID without exposing private student PII',
          parameters: [
            { name: 'code', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '400': errorResponses['400'],
          },
        },
      },
      '/api/admin/certificates': {
        get: {
          tags: ['Admin'],
          summary: 'List and search all issued completion certificates',
          security: bearerAuth,
          parameters: [
            { name: 'search', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['all', 'active', 'revoked'] } },
          ],
          responses: {
            '200': successEnvelope({ type: 'array', items: { type: 'object' } }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/certificates/{certificateId}/download': {
        get: {
          tags: ['Admin'],
          summary: 'Download any issued certificate PDF (Admin/Super Admin)',
          security: bearerAuth,
          parameters: [
            { name: 'certificateId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': { description: 'PDF binary stream', content: { 'application/pdf': {} } },
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/certificates/{certificateId}/revoke': {
        post: {
          tags: ['Admin'],
          summary: 'Revoke an issued certificate (Super Admin only)',
          security: bearerAuth,
          parameters: [
            { name: 'certificateId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': successEnvelope({ type: 'object' }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
      '/api/admin/telegram': {
        get: {
          tags: ['Admin'],
          summary: 'List all student Telegram community access records',
          security: bearerAuth,
          responses: {
            '200': successEnvelope({
              type: 'array',
              items: { $ref: '#/components/schemas/TelegramAccess' },
            }),
            '401': errorResponses['401'],
            '403': errorResponses['403'],
          },
        },
      },
      '/api/admin/telegram/{studentId}/revoke': {
        post: {
          tags: ['Admin'],
          summary: 'Revoke a student Telegram invitation link and remove channel membership',
          security: bearerAuth,
          parameters: [{ $ref: '#/components/parameters/StudentId' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['course_id'],
                  properties: { course_id: { type: 'string', format: 'uuid' } },
                },
              },
            },
          },
          responses: {
            '200': successEnvelope({ $ref: '#/components/schemas/TelegramAccess' }),
            '400': errorResponses['400'],
            '401': errorResponses['401'],
            '403': errorResponses['403'],
            '404': errorResponses['404'],
          },
        },
      },
    },
  };
}
