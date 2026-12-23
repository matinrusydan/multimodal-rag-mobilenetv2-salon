import type { SimulatePaymentRequest } from '@rag-salon/shared-types';
import { env } from '../config/env';
import {
  type AdminPaymentRow,
  type PaymentRow,
  paymentRepository,
} from '../repositories/PaymentRepository';
import { type ReservationRow, reservationRepository } from '../repositories/ReservationRepository';
import { userRepository } from '../repositories/UserRepository';
import { normalizeAccessCode } from '../utils/accessCode';
import { HttpError } from '../utils/problemDetails';
import {
  allocateUniqueCode,
  convertStaticToDynamicQris,
  extractAllRupiahAmountsFromNotification,
  generateQrisDataUrl,
  isIncomingPaymentNotification,
  parseRawWebhookPayload,
} from '../utils/qris';
import { qrisConfig, validateMerchant } from './QrisConfig';
import { telegramService } from './TelegramService';

interface AuthLike {
  userId: number;
  permissions: string[];
  type: number;
}

export interface SimulatePaymentResult {
  paymentId: string;
  status: 'paid';
  amount: number;
  paidAt: string;
}

export interface QrisPaymentDetail {
  paymentId: string;
  reservationId: string;
  method: string;
  status: string;
  baseAmount: number;
  uniqueCode: number;
  payableAmount: number;
  amount: number;
  qrisPayload: string | null;
  qrDataUrl: string | null;
  nmid: string;
  merchantName: string;
  confirmedAt: string | null;
  paidAt: string | null;
  rejectionReason: string | null;
  telegramNotified?: boolean;
}

export interface AdminPaymentItem {
  id: number;
  code: string;
  reservationId: number;
  reservationCode: string;
  reservationDate: string;
  userId: number | null;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  serviceNames: string | null;
  method: string;
  status: string;
  amount: number;
  baseAmount: number;
  uniqueCode: number;
  qrisNmid: string | null;
  qrisMerchantName: string | null;
  confirmedByCustomerAt: string | null;
  verifiedBy: string | null;
  rejectionReason: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapAdminPayment(row: AdminPaymentRow): AdminPaymentItem {
  return {
    id: row.id,
    code: row.code,
    reservationId: row.reservation_id,
    reservationCode: row.reservation_code,
    reservationDate: row.reservation_date,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    serviceNames: row.service_names,
    method: row.method,
    status: row.status,
    amount: Number(row.amount),
    baseAmount: Number(row.base_amount ?? row.amount),
    uniqueCode: Number(row.unique_code ?? 0),
    qrisNmid: row.qris_nmid,
    qrisMerchantName: row.qris_merchant_name,
    confirmedByCustomerAt: row.confirmed_by_customer_at,
    verifiedBy: row.verified_by,
    rejectionReason: row.rejection_reason,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class PaymentService {
  private ensureAdminAccess(auth: AuthLike, actionMessage: string) {
    const isSuper = auth.type === 0 || auth.permissions.includes('*');
    const hasBroadRead =
      auth.permissions.includes('reservations.read') ||
      auth.permissions.includes('payments.manage');
    if (!isSuper && !hasBroadRead) {
      throw new HttpError(403, `Anda tidak memiliki izin untuk ${actionMessage}`);
    }
  }

  private ensureReservationAccess(auth: AuthLike, ownerId: number | null) {
    if (
      auth.type !== 0 &&
      !auth.permissions.includes('reservations.read') &&
      ownerId !== auth.userId
    ) {
      throw new HttpError(403, 'Anda tidak memiliki izin untuk aksi ini');
    }
  }

  private async toQrisDetail(
    payment: PaymentRow,
    reservationCode: string,
    extra?: { telegramNotified?: boolean },
  ): Promise<QrisPaymentDetail> {
    const qrDataUrl = payment.qris_payload ? await generateQrisDataUrl(payment.qris_payload) : null;
    return {
      paymentId: payment.code,
      reservationId: reservationCode,
      method: payment.method,
      status: payment.status,
      baseAmount: Number(payment.base_amount ?? payment.amount),
      uniqueCode: Number(payment.unique_code ?? 0),
      payableAmount: Number(payment.amount),
      amount: Number(payment.amount),
      qrisPayload: payment.qris_payload,
      qrDataUrl,
      nmid: payment.qris_nmid || env.QRIS_MERCHANT_NMID,
      merchantName: payment.qris_merchant_name || env.QRIS_MERCHANT_NAME,
      confirmedAt: payment.confirmed_by_customer_at,
      paidAt: payment.paid_at,
      rejectionReason: payment.rejection_reason,
      ...(extra ?? {}),
    };
  }

  private async findPaymentByTarget(target: number | string): Promise<PaymentRow> {
    const payment =
      typeof target === 'number'
        ? await paymentRepository.findById(target)
        : /^\d+$/.test(target.trim())
          ? await paymentRepository.findById(Number(target.trim()))
          : await paymentRepository.findByCode(target.trim().toUpperCase());
    if (!payment) {
      throw new HttpError(404, 'Pembayaran tidak ditemukan');
    }
    return payment;
  }

  async listAdmin(
    auth: AuthLike,
    query: {
      page: number;
      pageSize?: number;
      limit?: number;
      status?: string;
      search?: string;
      from?: string;
      to?: string;
    },
  ): Promise<{
    items: AdminPaymentItem[];
    total: number;
    page: number;
    pageSize: number;
    limit: number;
  }> {
    this.ensureAdminAccess(auth, 'melihat daftar pembayaran');
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? query.limit ?? 20));
    const { rows, total } = await paymentRepository.listAdmin({
      page,
      pageSize,
      status: query.status,
      from: query.from,
      to: query.to,
      search: query.search,
    });
    return {
      items: rows.map(mapAdminPayment),
      total,
      page,
      pageSize,
      limit: pageSize,
    };
  }

  async detailAdmin(auth: AuthLike, id: number): Promise<AdminPaymentItem> {
    this.ensureAdminAccess(auth, 'melihat detail pembayaran');
    const row = await paymentRepository.findAdminById(id);
    if (!row) {
      throw new HttpError(404, 'Pembayaran tidak ditemukan');
    }
    return mapAdminPayment(row);
  }

  /** The random access code replaces a login for guests. */
  private async reservationByAccessCode(rawCode: string): Promise<ReservationRow> {
    const code = normalizeAccessCode(rawCode);
    const reservation = code ? await reservationRepository.findByAccessCode(code) : undefined;
    if (!reservation) throw new HttpError(404, 'Kode reservasi tidak ditemukan');
    return reservation;
  }

  async createOrGetQrisByAccessCode(accessCode: string): Promise<QrisPaymentDetail> {
    return this.prepareQris(await this.reservationByAccessCode(accessCode));
  }

  async confirmByAccessCode(accessCode: string): Promise<QrisPaymentDetail> {
    const reservation = await this.reservationByAccessCode(accessCode);
    const existing = await paymentRepository.findByReservationId(reservation.id);
    // Do not let an open endpoint send the same Telegram message over and over.
    if (existing?.status === 'awaiting_verification') {
      return this.toQrisDetail(existing, reservation.code, { telegramNotified: false });
    }
    return this.confirmReservation(reservation);
  }

  async statusByAccessCode(accessCode: string): Promise<QrisPaymentDetail | null> {
    const reservation = await this.reservationByAccessCode(accessCode);
    const payment = await paymentRepository.findByReservationId(reservation.id);
    return payment ? this.toQrisDetail(payment, reservation.code) : null;
  }

  async createOrGetQrisPayment(
    auth: AuthLike,
    reservationCode: string,
  ): Promise<QrisPaymentDetail> {
    const reservation = await reservationRepository.findByCode(reservationCode);
    if (!reservation) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    this.ensureReservationAccess(auth, reservation.user_id);
    return this.prepareQris(reservation);
  }

  private async prepareQris(reservation: ReservationRow): Promise<QrisPaymentDetail> {
    if (reservation.status === 'cancelled') {
      throw new HttpError(409, 'Reservasi dibatalkan, tidak dapat dibayar');
    }

    const existing = await paymentRepository.findByReservationId(reservation.id);
    if (existing?.status === 'paid') {
      return this.toQrisDetail(existing, reservation.code);
    }

    if (
      existing &&
      existing.status !== 'failed' &&
      existing.qris_payload &&
      Number(existing.base_amount ?? 0) === Number(reservation.total)
    ) {
      return this.toQrisDetail(existing, reservation.code);
    }

    const activePayableAmounts = await paymentRepository.findActivePendingPayableAmounts();
    const { uniqueCode, payableAmount } = allocateUniqueCode(
      reservation.total,
      activePayableAmounts,
    );
    const config = await qrisConfig();
    if (env.NODE_ENV === 'production' || config.updatedAt) validateMerchant(config);
    const dynamicQris = convertStaticToDynamicQris(config.payload, payableAmount, config);

    const saved = existing
      ? await paymentRepository.updateQrisDraft(existing.id, {
          method: 'qris',
          status: 'pending',
          amount: payableAmount,
          base_amount: reservation.total,
          unique_code: uniqueCode,
          qris_payload: dynamicQris.dynamicPayload,
          qris_nmid: dynamicQris.nmid,
          qris_merchant_name: dynamicQris.merchantName,
        })
      : await paymentRepository.create({
          reservation_id: reservation.id,
          user_id: reservation.user_id,
          method: 'qris',
          status: 'pending',
          amount: payableAmount,
          base_amount: reservation.total,
          unique_code: uniqueCode,
          qris_payload: dynamicQris.dynamicPayload,
          qris_nmid: dynamicQris.nmid,
          qris_merchant_name: dynamicQris.merchantName,
        });

    if (!saved) {
      throw new HttpError(500, 'Gagal membuat transaksi QRIS');
    }
    return this.toQrisDetail(saved, reservation.code);
  }

  async confirmByCustomer(auth: AuthLike, reservationCode: string): Promise<QrisPaymentDetail> {
    const reservation = await reservationRepository.findByCode(reservationCode);
    if (!reservation) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    this.ensureReservationAccess(auth, reservation.user_id);
    return this.confirmReservation(reservation);
  }

  private async confirmReservation(reservation: ReservationRow): Promise<QrisPaymentDetail> {
    if (reservation.status === 'cancelled') {
      throw new HttpError(409, 'Reservasi dibatalkan, tidak dapat dikonfirmasi');
    }

    let existing = await paymentRepository.findByReservationId(reservation.id);
    if (!existing || !existing.qris_payload) {
      await this.prepareQris(reservation);
      existing = await paymentRepository.findByReservationId(reservation.id);
    }
    if (!existing) {
      throw new HttpError(500, 'Gagal menyiapkan data pembayaran');
    }
    if (existing.status === 'paid') {
      return this.toQrisDetail(existing, reservation.code, { telegramNotified: false });
    }

    const updated = await paymentRepository.markAwaitingVerification(existing.id);
    if (!updated) {
      throw new HttpError(500, 'Gagal memperbarui status konfirmasi pembayaran');
    }

    const customer = reservation.user_id
      ? await userRepository.findById(reservation.user_id)
      : undefined;
    const telegramNotified = await telegramService.notifyPaymentConfirmation({
      payment: updated,
      reservationCode: reservation.code,
      customerName:
        reservation.customer_name ?? customer?.name ?? `Pelanggan #${reservation.user_id}`,
      customerEmail: customer?.email,
      customerPhone: reservation.customer_phone ?? undefined,
      date: reservation.date,
      time: reservation.time,
    });

    return this.toQrisDetail(updated, reservation.code, { telegramNotified });
  }

  async simulate(auth: AuthLike, input: SimulatePaymentRequest): Promise<SimulatePaymentResult> {
    if (env.NODE_ENV === 'production') throw new HttpError(404, 'Fitur tidak tersedia.');
    const reservation = await reservationRepository.findByCode(input.reservationId);
    if (!reservation) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    this.ensureReservationAccess(auth, reservation.user_id);
    if (reservation.status === 'cancelled') {
      throw new HttpError(409, 'Reservasi dibatalkan, tidak dapat dibayar');
    }

    const existing = await paymentRepository.findByReservationId(reservation.id);
    if (existing?.status === 'paid') {
      throw new HttpError(409, 'Reservasi sudah dibayar');
    }

    const payment =
      existing ??
      (await paymentRepository.create({
        reservation_id: reservation.id,
        user_id: reservation.user_id,
        method: input.method,
        amount: reservation.total,
      }));
    const paid = await paymentRepository.markPaid(payment.id, `simulate:#${auth.userId}`);
    if (!paid) throw new HttpError(500, 'Gagal memproses pembayaran');

    return {
      paymentId: paid.code,
      status: 'paid',
      amount: paid.amount,
      paidAt: paid.paid_at ?? new Date().toISOString(),
    };
  }

  async verifyByIdOrCode(
    target: number | string,
    verifiedBy: string,
    options?: { notifyTelegram?: boolean },
  ): Promise<{ payment: PaymentRow; reservationCode: string; alreadyPaid: boolean }> {
    const payment = await this.findPaymentByTarget(target);
    const resWrap = await reservationRepository.findById(payment.reservation_id);
    const reservationCode = resWrap?.reservation.code ?? `RES-${payment.reservation_id}`;

    if (payment.status === 'paid') {
      return { payment, reservationCode, alreadyPaid: true };
    }

    const updated = await paymentRepository.markPaid(payment.id, verifiedBy);
    if (!updated) {
      throw new HttpError(500, 'Gagal memverifikasi pembayaran');
    }

    if (options?.notifyTelegram) {
      await telegramService.notifyPaymentVerified({
        payment: updated,
        reservationCode,
        verifiedBy,
      });
    }

    return { payment: updated, reservationCode, alreadyPaid: false };
  }

  /** Test reservations only (see TestingService). Sends no Telegram message. */
  async approveTestPayment(reservationId: number, by: string): Promise<{ status: string }> {
    const payment = await paymentRepository.findByReservationId(reservationId);
    if (!payment) throw new HttpError(404, 'Pembayaran belum dibuat');
    const result = await this.verifyByIdOrCode(payment.id, by);
    return { status: result.payment.status };
  }

  async rejectByIdOrCode(
    target: number | string,
    verifiedBy: string,
    reason?: string,
  ): Promise<{ payment: PaymentRow; reservationCode: string }> {
    const payment = await this.findPaymentByTarget(target);
    if (payment.status === 'paid') {
      throw new HttpError(409, 'Pembayaran sudah berstatus lunas');
    }
    const updated = await paymentRepository.markRejected(payment.id, verifiedBy, reason);
    if (!updated) {
      throw new HttpError(500, 'Gagal menolak pembayaran');
    }
    const resWrap = await reservationRepository.findById(payment.reservation_id);
    const reservationCode = resWrap?.reservation.code ?? `RES-${payment.reservation_id}`;
    return { payment: updated, reservationCode };
  }

  async verifyByAdmin(auth: AuthLike, id: number): Promise<AdminPaymentItem> {
    this.ensureAdminAccess(auth, 'memverifikasi pembayaran');
    await this.verifyByIdOrCode(id, `admin:#${auth.userId}`, { notifyTelegram: true });
    const row = await paymentRepository.findAdminById(id);
    if (!row) throw new HttpError(404, 'Pembayaran tidak ditemukan');
    return mapAdminPayment(row);
  }

  async rejectByAdmin(auth: AuthLike, id: number, reason?: string): Promise<AdminPaymentItem> {
    this.ensureAdminAccess(auth, 'menolak pembayaran');
    await this.rejectByIdOrCode(id, `admin:#${auth.userId}`, reason);
    const row = await paymentRepository.findAdminById(id);
    if (!row) throw new HttpError(404, 'Pembayaran tidak ditemukan');
    return mapAdminPayment(row);
  }

  async listPendingForTelegram(): Promise<AdminPaymentRow[]> {
    return paymentRepository.listPendingAdminPayments(10);
  }

  async processQrisNotificationWebhook(params: {
    secret: string | null | undefined;
    rawBody: string;
    contentType: string;
    queryParams?: URLSearchParams;
  }): Promise<{
    matched: boolean;
    reason?: string;
    paymentId?: string;
    reservationCode?: string;
    amount?: number;
  }> {
    if (!(await qrisConfig()).accepts(params.secret)) {
      throw new HttpError(401, 'Secret webhook QRIS tidak valid');
    }

    const parsed = parseRawWebhookPayload(params.rawBody, params.contentType, params.queryParams);
    const combinedText = `${parsed.title} ${parsed.body}`.trim();
    if (combinedText && !isIncomingPaymentNotification(parsed.title, parsed.body)) {
      await paymentRepository.insertWebhookLog({
        source: parsed.sourceApp,
        event_type: 'qris_notification',
        payload: parsed,
        status: 'ignored_non_incoming',
      });
      return { matched: false, reason: 'ignored_non_incoming' };
    }

    const candidates = Array.from(
      new Set([
        ...(parsed.amount ? [parsed.amount] : []),
        ...extractAllRupiahAmountsFromNotification(combinedText),
      ]),
    );

    for (const candidateAmount of candidates) {
      const matches = await paymentRepository.findMatchingPendingByAmount(candidateAmount);
      if (matches.length === 1) {
        const verified = await this.verifyByIdOrCode(matches[0].id, `webhook:${parsed.sourceApp}`, {
          notifyTelegram: true,
        });
        await paymentRepository.insertWebhookLog({
          source: parsed.sourceApp,
          event_type: 'qris_notification',
          payment_id: verified.payment.id,
          reservation_code: verified.reservationCode,
          payload: {
            ...parsed,
            matchedPaymentCode: verified.payment.code,
            amount: candidateAmount,
          },
          status: 'matched',
        });
        return {
          matched: true,
          paymentId: verified.payment.code,
          reservationCode: verified.reservationCode,
          amount: candidateAmount,
        };
      }
    }

    await paymentRepository.insertWebhookLog({
      source: parsed.sourceApp,
      event_type: 'qris_notification',
      payload: { ...parsed, candidates },
      status: 'unmatched_amount',
    });
    return { matched: false, reason: 'unmatched_amount' };
  }

  async status(auth: AuthLike, reservationCode: string): Promise<QrisPaymentDetail> {
    const reservation = await reservationRepository.findByCode(reservationCode);
    if (!reservation) {
      throw new HttpError(404, 'Reservasi tidak ditemukan');
    }
    // Invoice numbers are guessable, so being logged in is not enough.
    this.ensureReservationAccess(auth, reservation.user_id);
    const payment = await paymentRepository.findByReservationId(reservation.id);
    if (!payment) {
      throw new HttpError(404, 'Pembayaran belum dibuat');
    }
    return this.toQrisDetail(payment, reservation.code);
  }

  /** Ringkasan pemasukan untuk agent admin / dashboard. */
  async summary(
    from?: string,
    to?: string,
  ): Promise<{
    totalPaid: number;
    countPaid: number;
    pendingCount: number;
    period: { from: string | null; to: string | null };
    byMethod: Array<{ method: string; total: number; count: number }>;
  }> {
    const s = await paymentRepository.revenueSummary(from, to);
    return {
      totalPaid: s.total_paid,
      countPaid: s.count_paid,
      pendingCount: s.pending_count,
      period: { from: from ?? null, to: to ?? null },
      byMethod: s.by_method,
    };
  }
}

export const paymentService = new PaymentService();
