import { SERVICE_FIELD_LIMITS } from '@rag-salon/shared-types';
import { z } from 'zod';
import { idParamSchema } from './reservation.schema';

export const slugParamSchema = z.object({ slug: z.string().min(1) });

const createServiceBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Nama layanan minimal 3 karakter')
    .max(
      SERVICE_FIELD_LIMITS.nameMax,
      `Nama layanan maksimal ${SERVICE_FIELD_LIMITS.nameMax} karakter`,
    ),
  slug: z.string().trim().max(80).optional(),
  price: z.coerce.number().int().min(0, 'Harga tidak valid'),
  durationMin: z.coerce.number().int().min(1, 'Durasi minimal 1 menit'),
  description: z
    .string()
    .trim()
    .max(
      SERVICE_FIELD_LIMITS.descriptionMax,
      `Deskripsi layanan maksimal ${SERVICE_FIELD_LIMITS.descriptionMax} karakter`,
    )
    .nullable()
    .optional(),
  category: z
    .string()
    .trim()
    .min(1, 'Pilih kategori layanan')
    .max(
      SERVICE_FIELD_LIMITS.categoryMax,
      `Kategori maksimal ${SERVICE_FIELD_LIMITS.categoryMax} karakter`,
    ),
  image: z.string().trim().max(255).nullable().optional(),
  isActive: z.boolean().optional(),
});

const updateServiceBodySchema = createServiceBodySchema.partial();

export const createServiceSchema = { body: createServiceBodySchema };
export const updateServiceSchema = { body: updateServiceBodySchema };
export const serviceIdParamSchema = { params: idParamSchema };
