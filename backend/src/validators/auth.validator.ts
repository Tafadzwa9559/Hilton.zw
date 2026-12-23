import { z } from 'zod';

const PHONE_REGEX = /^[+]?[\d\s()-]{8,20}$/;

/**
 * Strictly whitelists student-editable profile fields.
 * `.strict()` rejects forbidden fields like `role`, `email`, or `id`.
 */
export const updateProfileSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name must be 120 characters or fewer')
      .optional(),
    phone_number: z
      .union([
        z
          .string()
          .trim()
          .regex(PHONE_REGEX, 'Phone number must be 8 to 20 valid phone characters'),
        z.null(),
        z.literal(''),
      ])
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.full_name !== undefined || data.phone_number !== undefined,
    { message: 'At least one updatable profile field must be provided' },
  );
