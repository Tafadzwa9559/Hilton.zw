import { z } from 'zod';

const PHONE_REGEX = /^[+]?[\d\s()-]{8,20}$/;

export const initializeSuperAdminSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name must be 120 characters or fewer'),
    email: z.string().trim().email('A valid email address is required'),
    phone_number: z
      .union([
        z
          .string()
          .trim()
          .regex(PHONE_REGEX, 'Phone number must be 8 to 20 valid characters'),
        z.null(),
        z.literal(''),
      ])
      .optional(),
    password: z
      .string()
      .min(12, 'Super Admin password must be at least 12 characters long')
      .max(128, 'Password must be 128 characters or fewer')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number')
      .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character'),
  })
  .strict();

export type InitializeSuperAdminInput = z.infer<typeof initializeSuperAdminSchema>;
