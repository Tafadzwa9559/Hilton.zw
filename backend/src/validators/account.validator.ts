import { z } from 'zod';

export const ACCOUNT_STATUS_VALUES = [
  'pending_verification',
  'pending_approval',
  'approved',
  'rejected',
  'suspended',
  'deleted',
] as const;

export const accountListQuerySchema = z.object({
  status: z.enum(['all', ...ACCOUNT_STATUS_VALUES]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const accountActionSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, 'Reason cannot exceed 500 characters')
    .optional(),
});

export const deleteStudentSchema = z.object({
  mode: z.enum(['soft', 'permanent']).default('soft'),
  reason: z
    .string()
    .trim()
    .max(500, 'Reason cannot exceed 500 characters')
    .optional(),
  confirm_email: z.string().trim().email().optional(),
});

export const revokeCertificateSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, 'Reason cannot exceed 500 characters')
    .optional(),
});

export type AccountListQueryInput = z.infer<typeof accountListQuerySchema>;
export type AccountActionInput = z.infer<typeof accountActionSchema>;
export type DeleteStudentBodyInput = z.infer<typeof deleteStudentSchema>;
