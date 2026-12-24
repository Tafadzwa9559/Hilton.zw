import { z } from 'zod';
import { uuidSchema } from './course.validator';

export const OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;

export const assessmentOptionInputSchema = z
  .object({
    option_label: z.enum(OPTION_LABELS),
    option_text: z
      .string()
      .trim()
      .min(1, 'Answer option text is required')
      .max(500, 'Answer option cannot exceed 500 characters'),
    is_correct: z.boolean(),
  })
  .strict();

export const assessmentQuestionInputSchema = z
  .object({
    question_number: z
      .number()
      .int()
      .min(1, 'Question number must be between 1 and 10')
      .max(10, 'Question number must be between 1 and 10'),
    question_text: z
      .string()
      .trim()
      .min(5, 'Question text must be at least 5 characters')
      .max(2000, 'Question text cannot exceed 2000 characters'),
    explanation: z
      .string()
      .trim()
      .max(2000, 'Explanation cannot exceed 2000 characters')
      .default(''),
    options: z
      .array(assessmentOptionInputSchema)
      .length(4, 'Every question must have exactly 4 answer options (A, B, C, D)')
      .superRefine((options, ctx) => {
        const labels = new Set(options.map((o) => o.option_label));
        if (labels.size !== 4) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Options must include unique labels A, B, C, and D',
          });
        }
        const correctCount = options.filter((o) => o.is_correct).length;
        if (correctCount !== 1) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Every question must have exactly 1 correct answer',
          });
        }
      }),
  })
  .strict();

export const upsertLessonAssessmentSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Assessment title must be at least 3 characters')
      .max(200)
      .optional(),
    instructions: z.string().trim().max(2000).optional(),
    pass_percentage: z.number().int().min(1).max(100).nullable().optional(),
  })
  .strict();

export const publishAssessmentSchema = z
  .object({
    published: z.boolean(),
  })
  .strict();

export const updateAssessmentSettingsSchema = z
  .object({
    default_pass_percentage: z.number().int().min(1).max(100).optional(),
    required_video_completion_percent: z.number().int().min(1).max(100).optional(),
    allow_unlimited_attempts: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one setting field must be provided',
  });

export const submitAssessmentAttemptSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            question_id: uuidSchema,
            selected_option_id: uuidSchema,
          })
          .strict(),
      )
      .length(10, 'You must answer all 10 questions before submitting')
      .refine(
        (answers) => new Set(answers.map((a) => a.question_id)).size === 10,
        {
          message: 'Each of the 10 questions must be answered exactly once',
        },
      ),
  })
  .strict();

export type AssessmentQuestionInput = z.infer<typeof assessmentQuestionInputSchema>;
export type UpsertLessonAssessmentInput = z.infer<typeof upsertLessonAssessmentSchema>;
export type UpdateAssessmentSettingsInput = z.infer<typeof updateAssessmentSettingsSchema>;
export type SubmitAssessmentAttemptInput = z.infer<typeof submitAssessmentAttemptSchema>;
