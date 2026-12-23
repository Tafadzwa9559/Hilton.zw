import { z } from 'zod';

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const createCourseSchema = z
  .object({
    title: z.string().trim().min(3, 'Course title must be at least 3 characters').max(200),
    description: z.string().trim().max(4000).default(''),
    thumbnail_url: z.string().url('Thumbnail must be a valid URL').nullable().optional(),
    published: z.boolean().optional().default(false),
  })
  .strict();

export const updateCourseSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(4000).optional(),
    thumbnail_url: z.string().url('Thumbnail must be a valid URL').nullable().optional(),
    published: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one course field must be provided',
  });

export const publishCourseSchema = z
  .object({
    published: z.boolean(),
  })
  .strict();

export const createModuleSchema = z
  .object({
    title: z.string().trim().min(2, 'Module title must be at least 2 characters').max(200),
    description: z.string().trim().max(2000).optional().default(''),
    sequence_number: z.number().int().min(1, 'Sequence number must be positive'),
  })
  .strict();

export const updateModuleSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    sequence_number: z.number().int().min(1).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one module field must be provided',
  });

export const createLessonSchema = z
  .object({
    course_id: uuidSchema,
    module_id: uuidSchema.nullable().optional(),
    title: z.string().trim().min(3, 'Lesson title must be at least 3 characters').max(200),
    description: z.string().trim().max(5000).default(''),
    duration_seconds: z.number().int().min(1, 'Duration must be at least 1 second').max(43200),
    sequence_number: z.number().int().min(1, 'Sequence number must be a positive integer'),
    published: z.boolean().optional().default(false),
  })
  .strict();

export const updateLessonSchema = z
  .object({
    module_id: uuidSchema.nullable().optional(),
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(5000).optional(),
    duration_seconds: z.number().int().min(1).max(43200).optional(),
    sequence_number: z.number().int().min(1).optional(),
    published: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one lesson field must be provided',
  });

export const reorderLessonsSchema = z
  .object({
    course_id: uuidSchema,
    lesson_ids: z
      .array(uuidSchema)
      .min(1, 'Provide at least one lesson ID')
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'lesson_ids must not contain duplicates',
      }),
  })
  .strict();

export const createVideoUploadSchema = z
  .object({
    lesson_id: uuidSchema,
    cors_origin: z.string().url().optional(),
  })
  .strict();

export const revokeTelegramSchema = z
  .object({
    course_id: uuidSchema,
  })
  .strict();
