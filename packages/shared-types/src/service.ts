import { z } from 'zod';

/** Batas panjang karakter yang dikalibrasi dengan kartu layanan di beranda dan katalog. */
export const SERVICE_FIELD_LIMITS = {
  nameMax: 36,
  categoryMax: 24,
  descriptionMax: 160,
  benefitMax: 60,
  benefitsMax: 8,
} as const;

export const ServiceSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  price: z.number().nonnegative(),
  durationMin: z.number().int().positive(),
  description: z.string(),
  category: z.string().optional(),
  image: z.string().optional(),
  benefits: z.array(z.string()).optional(),
  isFeatured: z.boolean().optional(),
});
export type Service = z.infer<typeof ServiceSchema>;

export const ServiceListResponseSchema = z.array(ServiceSchema);
export type ServiceListResponse = z.infer<typeof ServiceListResponseSchema>;
