import {
  ConfirmPaymentRequestSchema,
  CreateQrisPaymentRequestSchema,
  SimulatePaymentRequestSchema,
} from '@rag-salon/shared-types';
import { z } from 'zod';

export const simulateSchema = { body: SimulatePaymentRequestSchema };
export const createQrisSchema = { body: CreateQrisPaymentRequestSchema };
export const confirmPaymentSchema = { body: ConfirmPaymentRequestSchema };
export const paymentIdSchema = { params: z.object({ id: z.string().min(1) }) };
export const adminPaymentParamsSchema = {
  params: z.object({ id: z.coerce.number().int().positive() }),
};
export const rejectPaymentSchema = {
  params: adminPaymentParamsSchema.params,
  body: z
    .object({
      reason: z.string().trim().max(250).optional(),
    })
    .optional()
    .default({}),
};
export const adminPaymentsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(['pending', 'awaiting_verification', 'paid', 'failed', 'expired']).optional(),
    search: z.string().trim().max(200).optional(),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  }),
};
