import type {
  CreateGuestReservationRequest,
  CreateReservationRequest,
  Reservation,
} from '@rag-salon/shared-types';
import { type PaymentRow, paymentRepository } from '../repositories/PaymentRepository';
import {
  type ReservationWithItems,
  reservationRepository,
} from '../repositories/ReservationRepository';
import { serviceRepository } from '../repositories/ServiceRepository';
import { generateAccessCode, normalizeAccessCode } from '../utils/accessCode';
import { HttpError } from '../utils/problemDetails';

interface AuthLike {
  userId: number;
  permissions: string[];
  type: number;
}

function canAccessAll(auth: AuthLike): boolean {
  return auth.type === 0 || auth.permissions.includes('reservations.read');
}

function assertCanAccess(auth: AuthLike, userId: number | null): void {
  if (!canAccessAll(auth) && userId !== auth.userId) {
    throw new HttpError(403, 'Anda tidak memiliki izin untuk aksi ini');
  }
}

/** pg returns DATE as a local-midnight Date; keep the calendar day whatever the time zone. */
function calendarDay(value: string | Date): string {
  return value instanceof Date ? value.toLocaleDateString('sv-SE') : value.slice(0, 10);
}

function mapPayment(payment: PaymentRow): NonNullable<Reservation['payment']> {
  return {
    status: payment.status as NonNullable<Reservation['payment']>['status'],
    amount: Number(payment.amount),
    uniqueCode: Number(payment.unique_code ?? 0),
    paidAt: payment.paid_at,
    rejectionReason: payment.rejection_reason,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505';
}

function mapReservation(withItems: ReservationWithItems): Reservation {
  return {
    id: withItems.reservation.code,
    userId: withItems.reservation.user_id,
    customerName: withItems.reservation.customer_name ?? undefined,
    phone: withItems.reservation.customer_phone ?? undefined,
    accessCode: withItems.reservation.access_code ?? undefined,
    items: withItems.items.map((item) => ({
      serviceId: item.service_id,
      serviceName: item.service_name,
      price: item.price,
    })),
    total: withItems.reservation.total,
    date: calendarDay(withItems.reservation.date),
    time: withItems.reservation.time.slice(0, 5),
    notes: withItems.reservation.notes ?? undefined,
    status: withItems.reservation.status as Reservation['status'],
    createdAt: withItems.reservation.created_at,
  };
}

export class ReservationService {
  async create(userId: number, input: CreateReservationRequest): Promise<Reservation> {
    return this.book(input, {
      user_id: userId,
      customer_name: input.name,
      customer_phone: input.phone,
    });
  }

  async createGuest(input: CreateGuestReservationRequest): Promise<Reservation> {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
    if (input.date <= today) throw new HttpError(400, 'Pilih tanggal mulai besok');
    return this.book(input, {
      user_id: null,
      customer_name: input.name,
      customer_phone: input.phone,
    });
  }

  private async book(
    input: CreateReservationRequest,
    customer: { user_id: number | null; customer_name?: string; customer_phone?: string },
  ): Promise<Reservation> {
    const services = await serviceRepository.findByIds(input.serviceIds);
    if (services.length !== input.serviceIds.length) {
      throw new HttpError(400, 'Satu atau lebih layanan tidak tersedia');
    }

    const total = services.reduce((sum, s) => sum + s.price, 0);

    // The invoice number is a per-day sequence, so two bookings at once can collide. Try again.
    for (let attempt = 1; ; attempt++) {
      try {
        const created = await reservationRepository.create({
          ...customer,
          code: await reservationRepository.nextInvoiceCode(input.date),
          access_code: generateAccessCode(),
          date: input.date,
          time: input.time,
          notes: input.notes,
          total,
          items: services.map((s) => ({ service_id: s.id, service_name: s.name, price: s.price })),
        });
        return mapReservation(created);
      } catch (error) {
        if (attempt >= 3 || !isUniqueViolation(error)) throw error;
      }
    }
  }

  /** `mine` keeps the personal history personal, also for staff who may read everything. */
  async list(auth: AuthLike, options: { mine?: boolean } = {}): Promise<Reservation[]> {
    const rows =
      canAccessAll(auth) && !options.mine
        ? await reservationRepository.listAll()
        : await reservationRepository.listByUser(auth.userId);
    const ids = rows.map((row) => row.id);
    const [items, payments] = await Promise.all([
      reservationRepository.itemsFor(ids),
      paymentRepository.findByReservationIds(ids),
    ]);
    return rows.map((reservation) => {
      const payment = payments.find((p) => p.reservation_id === reservation.id);
      return {
        ...mapReservation({
          reservation,
          items: items.filter((item) => item.reservation_id === reservation.id),
        }),
        payment: payment ? mapPayment(payment) : null,
      };
    });
  }

  /** Anyone holding the code may see the booking, so the phone number is left out. */
  async byAccessCode(rawCode: string): Promise<Reservation> {
    const code = normalizeAccessCode(rawCode);
    const row = code ? await reservationRepository.findByAccessCode(code) : undefined;
    const withItems = row && (await reservationRepository.findById(row.id));
    if (!withItems) throw new HttpError(404, 'Kode reservasi tidak ditemukan');
    const payment = await paymentRepository.findByReservationId(withItems.reservation.id);
    return {
      ...mapReservation(withItems),
      phone: undefined,
      payment: payment ? mapPayment(payment) : null,
    };
  }

  async byReservationId(auth: AuthLike, id: number): Promise<Reservation> {
    const withItems = await reservationRepository.findById(id);
    if (!withItems) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    assertCanAccess(auth, withItems.reservation.user_id);
    return mapReservation(withItems);
  }

  async byCode(auth: AuthLike, code: string): Promise<Reservation> {
    const row = await reservationRepository.findByCode(code);
    if (!row) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    assertCanAccess(auth, row.user_id);
    const withItems = await reservationRepository.findById(row.id);
    if (!withItems) throw new HttpError(404, 'Reservasi tidak ditemukan');
    return mapReservation(withItems);
  }

  async cancel(auth: AuthLike, code: string): Promise<Reservation> {
    const row = await reservationRepository.findByCode(code);
    if (!row) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    assertCanAccess(auth, row.user_id);
    if (row.status === 'cancelled') {
      throw new HttpError(409, 'Reservasi sudah dibatalkan');
    }
    const updated = await reservationRepository.updateStatus(row.id, 'cancelled');
    if (!updated) throw new HttpError(404, 'Reservasi tidak ditemukan');
    const items = (await reservationRepository.findById(row.id))?.items ?? [];
    return mapReservation({ reservation: updated, items });
  }

  /** Admin: ubah status reservasi ke salah satu status valid. */
  async updateStatus(code: string, status: string): Promise<Reservation> {
    const allowed = ['pending', 'confirmed', 'completed', 'cancelled'];
    if (!allowed.includes(status)) {
      throw new HttpError(400, 'Status tidak valid');
    }
    const row = await reservationRepository.findByCode(code);
    if (!row) throw new HttpError(404, 'Reservasi tidak ditemukan');
    const updated = await reservationRepository.updateStatus(row.id, status);
    if (!updated) throw new HttpError(404, 'Reservasi tidak ditemukan');
    const items = (await reservationRepository.findById(row.id))?.items ?? [];
    return mapReservation({ reservation: updated, items });
  }

  /** Statistik reservasi untuk agent admin / dashboard. */
  async stats(days = 7): Promise<{
    total: number;
    byStatus: Array<{ status: string; count: number }>;
    byDay: Array<{ date: string; count: number; total: number }>;
  }> {
    const s = await reservationRepository.stats(days);
    return {
      total: s.total,
      byStatus: s.by_status.map((r) => ({ status: r.status, count: r.count })),
      byDay: s.by_day.map((r) => ({ date: r.date, count: r.count, total: r.total })),
    };
  }
}

export const reservationService = new ReservationService();
