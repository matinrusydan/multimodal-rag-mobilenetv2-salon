import { z } from 'zod';

import { PaymentStatusSchema } from './payment';
import { PhoneSchema } from './phone';

export const ReservationStatusSchema = z.enum(['pending', 'confirmed', 'cancelled', 'completed']);
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;

const CustomerNameSchema = z.string().trim().min(2, 'Nama wajib diisi').max(100);

export const CreateReservationRequestSchema = z.object({
  /** Falls back to the account name when a signed-in customer leaves it out. */
  name: CustomerNameSchema.optional(),
  serviceIds: z.array(z.number().int().positive()).min(1, 'Pilih minimal satu layanan'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'Format waktu tidak valid'),
  notes: z.string().max(500).optional(),
  phone: PhoneSchema.optional(),
});
export type CreateReservationRequest = z.infer<typeof CreateReservationRequestSchema>;

/** Reservasi tanpa akun: nama dan nomor telepon wajib supaya salon bisa menghubungi. */
export const CreateGuestReservationRequestSchema = CreateReservationRequestSchema.extend({
  name: CustomerNameSchema,
  phone: PhoneSchema,
  date: z.string().date('Tanggal tidak valid'),
  time: z.string().regex(/^(0[6-9]|1\d|2[01]):00$/, 'Jam di luar jam operasional'),
});
export type CreateGuestReservationRequest = z.infer<typeof CreateGuestReservationRequestSchema>;

export const ReservationAccessRequestSchema = z.object({
  accessCode: z.string().trim().min(1, 'Kode reservasi wajib diisi').max(40),
});
export type ReservationAccessRequest = z.infer<typeof ReservationAccessRequestSchema>;

export const ReservationItemSchema = z.object({
  serviceId: z.number().int().positive(),
  serviceName: z.string(),
  price: z.number().nonnegative(),
});
export type ReservationItem = z.infer<typeof ReservationItemSchema>;

/** Ringkasan pembayaran yang ditampilkan di dalam reservasi. */
export const ReservationPaymentSchema = z.object({
  status: PaymentStatusSchema,
  amount: z.number().nonnegative(),
  uniqueCode: z.number().nonnegative(),
  paidAt: z.string().nullable(),
  rejectionReason: z.string().nullable(),
});
export type ReservationPayment = z.infer<typeof ReservationPaymentSchema>;

export const ReservationSchema = z.object({
  id: z.string(),
  /** Null untuk reservasi tanpa akun. */
  userId: z.number().int().positive().nullable(),
  customerName: z.string().optional(),
  phone: z.string().optional(),
  /** Tidak ada pada reservasi yang dibuat sebelum fitur kode tersedia. */
  accessCode: z.string().optional(),
  payment: ReservationPaymentSchema.nullable().optional(),
  items: z.array(ReservationItemSchema),
  total: z.number().nonnegative(),
  date: z.string(),
  time: z.string(),
  notes: z.string().optional(),
  status: ReservationStatusSchema,
  createdAt: z.string(),
});
export type Reservation = z.infer<typeof ReservationSchema>;
