import { z } from 'zod';

export const PhoneSchema = z
  .string()
  .trim()
  .max(20)
  .refine((value) => /^\+?[\d\s-]+$/.test(value) && value.replace(/\D/g, '').length >= 10, {
    message: 'Nomor WhatsApp minimal 10 digit',
  });
