import { z } from 'zod';
import { uuidSchema } from './course.validator';

export const startProgressSessionSchema = z
  .object({
    lesson_id: uuidSchema,
  })
  .strict();

export const heartbeatProgressSchema = z
  .object({
    session_id: uuidSchema,
    session_token: z.string().min(16, 'Invalid session token').max(256),
    current_time_seconds: z.number().min(0).max(43200).optional(),
    playback_rate: z.number().min(0.25).max(2.0).optional().default(1.0),
  })
  .strict();

export const completeLessonSchema = z
  .object({
    lesson_id: uuidSchema,
    session_id: uuidSchema,
    session_token: z.string().min(16, 'Invalid session token').max(256),
  })
  .strict();

export const telegramCourseActionSchema = z
  .object({
    course_id: uuidSchema,
  })
  .strict();
