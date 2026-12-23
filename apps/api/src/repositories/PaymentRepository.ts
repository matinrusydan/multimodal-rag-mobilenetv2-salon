import { generatePaymentId } from '@rag-salon/shared-utils';
import { HttpError } from '../utils/problemDetails';
import { BaseRepository } from './BaseRepository';

export interface PaymentRow {
  id: number;
  code: string;
  reservation_id: number;
  user_id: number | null;
  method: string;
  status: string;
  amount: number;
  base_amount: number | null;
  unique_code: number | null;
  qris_payload: string | null;
  qris_nmid: string | null;
  qris_merchant_name: string | null;
  confirmed_by_customer_at: string | null;
  verified_by: string | null;
  rejection_reason: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminPaymentRow extends PaymentRow {
  reservation_code: string;
  reservation_date: string;
  customer_id: number | null;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  service_names: string | null;
}

export class PaymentRepository extends BaseRepository {
  // One row per visit. Never multiply a payment when a reservation contains several services.
  async dashboard(end: string, days: number) {
    const result = await this.db.raw(
      `
      SELECT r.code,r.date::text AS day, to_char(r.time,'HH24:MI') AS time,
          coalesce(r.customer_name,u.name) AS customer,r.status AS reservation,r.total,
          p.code AS payment,coalesce(p.status,'unpaid') AS status,p.amount,
          coalesce(items.entries,'[]'::json) AS items
      FROM reservations r LEFT JOIN users u ON u.id=r.user_id
      LEFT JOIN LATERAL (
        SELECT code,status,amount FROM payments WHERE reservation_id=r.id
        ORDER BY (status='paid') DESC, id DESC LIMIT 1
      ) p ON true
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object('name',i.service_name,'price',i.price,'category',s.category) ORDER BY i.id) AS entries
        FROM reservation_items i JOIN services s ON s.id=i.service_id WHERE i.reservation_id=r.id
      ) items ON true
      WHERE r.date BETWEEN ?::date - ?::integer AND ?::date ORDER BY r.date,r.time,r.id
    `,
      [end, days * 2 - 1, end],
    );
    return result.rows;
  }
  private adminQuery() {
    return this.db('payments as p')
      .join('reservations as r', 'r.id', 'p.reservation_id')
      .leftJoin('users as u', 'u.id', 'p.user_id')
      .leftJoin('reservation_items as ri', 'ri.reservation_id', 'r.id')
      .select(
        'p.id',
        'p.code',
        'p.reservation_id',
        'p.user_id',
        'p.method',
        'p.status',
        'p.amount',
        'p.base_amount',
        'p.unique_code',
        'p.qris_payload',
        'p.qris_nmid',
        'p.qris_merchant_name',
        'p.confirmed_by_customer_at',
        'p.verified_by',
        'p.rejection_reason',
        'p.paid_at',
        'p.created_at',
        'p.updated_at',
        'r.code as reservation_code',
        'r.date as reservation_date',
        'u.id as customer_id',
        this.db.raw('coalesce(r.customer_name, u.name) as customer_name'),
        'u.email as customer_email',
        'r.customer_phone',
        this.db.raw("string_agg(DISTINCT ri.service_name, ', ') as service_names"),
      )
      .groupBy(
        'p.id',
        'p.code',
        'p.reservation_id',
        'p.user_id',
        'p.method',
        'p.status',
        'p.amount',
        'p.base_amount',
        'p.unique_code',
        'p.qris_payload',
        'p.qris_nmid',
        'p.qris_merchant_name',
        'p.confirmed_by_customer_at',
        'p.verified_by',
        'p.rejection_reason',
        'p.paid_at',
        'p.created_at',
        'p.updated_at',
        'r.code',
        'r.date',
        'u.id',
        'u.name',
        'u.email',
        'r.customer_name',
        'r.customer_phone',
      );
  }

  async listAdmin(input: {
    page: number;
    pageSize: number;
    status?: string;
    search?: string;
    from?: string;
    to?: string;
  }): Promise<{ rows: AdminPaymentRow[]; total: number }> {
    const applyFilters = (query: any) => {
      if (input.status) query.where('p.status', input.status);
      if (input.from) query.where('r.date', '>=', input.from);
      if (input.to) query.where('r.date', '<=', input.to);
      if (input.search) {
        const term = `%${input.search}%`;
        query.where((builder: any) =>
          builder
            .whereILike('p.code', term)
            .orWhereILike('u.name', term)
            .orWhereILike('u.email', term)
            .orWhereILike('r.customer_name', term)
            .orWhereILike('r.customer_phone', term)
            .orWhereILike('r.code', term),
        );
      }
      return query;
    };
    const count = applyFilters(
      this.db('payments as p')
        .join('reservations as r', 'r.id', 'p.reservation_id')
        .leftJoin('users as u', 'u.id', 'p.user_id'),
    );
    const totalRow = (await count.countDistinct({ total: 'p.id' }).first()) as {
      total?: number | string;
    };
    const rows = (await applyFilters(this.adminQuery())
      .orderByRaw(
        "case when p.status='awaiting_verification' then 0 when p.status='pending' then 1 else 2 end",
      )
      .orderBy('p.created_at', 'desc')
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize)) as AdminPaymentRow[];
    return { rows, total: Number(totalRow?.total ?? 0) };
  }

  async findAdminById(id: number): Promise<AdminPaymentRow | undefined> {
    return this.adminQuery().where('p.id', id).first() as Promise<AdminPaymentRow | undefined>;
  }

  async findByReservationId(reservationId: number): Promise<PaymentRow | undefined> {
    return this.db<PaymentRow>('payments').where({ reservation_id: reservationId }).first();
  }

  async findByReservationIds(reservationIds: number[]): Promise<PaymentRow[]> {
    return this.db<PaymentRow>('payments').whereIn('reservation_id', reservationIds).orderBy('id');
  }

  async findByCode(code: string): Promise<PaymentRow | undefined> {
    return this.db<PaymentRow>('payments').where({ code }).first();
  }

  async findById(id: number): Promise<PaymentRow | undefined> {
    return this.db<PaymentRow>('payments').where({ id }).first();
  }

  async findActivePendingPayableAmounts(): Promise<Set<number>> {
    const rows = await this.db<PaymentRow>('payments')
      .whereIn('status', ['pending', 'awaiting_verification'])
      .where('amount', '>', 0)
      .select('amount');
    return new Set(rows.map((r) => Number(r.amount)));
  }

  async listPendingAdminPayments(limit = 10): Promise<AdminPaymentRow[]> {
    return (await this.adminQuery()
      .whereIn('p.status', ['pending', 'awaiting_verification'])
      .orderBy('p.created_at', 'desc')
      .limit(limit)) as AdminPaymentRow[];
  }

  async findMatchingPendingByAmount(amount: number): Promise<PaymentRow[]> {
    return this.db<PaymentRow>('payments')
      .whereIn('status', ['pending', 'awaiting_verification'])
      .where('amount', amount)
      .orderBy('created_at', 'desc');
  }

  async create(input: {
    reservation_id: number;
    user_id: number | null;
    method: string;
    amount: number;
    status?: string;
    base_amount?: number | null;
    unique_code?: number | null;
    qris_payload?: string | null;
    qris_nmid?: string | null;
    qris_merchant_name?: string | null;
  }): Promise<PaymentRow> {
    const code = generatePaymentId();
    const rows = await this.db<PaymentRow>('payments')
      .insert({ ...input, code })
      .returning('*');
    return rows[0];
  }

  async updateQrisDraft(
    paymentId: number,
    input: {
      method?: string;
      status?: string;
      amount: number;
      base_amount: number;
      unique_code: number;
      qris_payload: string;
      qris_nmid: string;
      qris_merchant_name: string;
    },
  ): Promise<PaymentRow | undefined> {
    await this.db<PaymentRow>('payments')
      .where({ id: paymentId })
      .whereNot('status', 'paid')
      .update({
        ...input,
        rejection_reason: null,
        updated_at: this.db.fn.now(),
      });
    return this.findById(paymentId);
  }

  async markAwaitingVerification(paymentId: number): Promise<PaymentRow | undefined> {
    await this.db<PaymentRow>('payments').where({ id: paymentId, status: 'pending' }).update({
      status: 'awaiting_verification',
      confirmed_by_customer_at: this.db.fn.now(),
      rejection_reason: null,
      updated_at: this.db.fn.now(),
    });
    return this.findById(paymentId);
  }

  async markPaid(paymentId: number, verifiedBy?: string): Promise<PaymentRow | undefined> {
    return this.db.transaction(async (trx) => {
      const payment = await trx<PaymentRow>('payments')
        .where({ id: paymentId })
        .forUpdate()
        .first();
      if (!payment) return undefined;
      if (payment.status === 'paid') throw new HttpError(409, 'Pembayaran sudah lunas.');
      if (!['pending', 'awaiting_verification'].includes(payment.status))
        throw new HttpError(409, 'Pembayaran sudah ditutup.');
      const count = await trx('reservations')
        .where({ id: payment.reservation_id })
        .whereIn('status', ['pending', 'confirmed'])
        .update({ status: 'confirmed', updated_at: trx.fn.now() });
      if (!count) throw new HttpError(409, 'Reservasi tidak aktif.');
      const [row] = await trx<PaymentRow>('payments')
        .where({ id: paymentId })
        .update({
          status: 'paid',
          paid_at: this.db.fn.now(),
          ...(verifiedBy ? { verified_by: verifiedBy } : {}),
          rejection_reason: null,
          updated_at: this.db.fn.now(),
        })
        .returning('*');
      return row;
    });
  }

  async markRejected(
    paymentId: number,
    verifiedBy: string,
    reason?: string,
  ): Promise<PaymentRow | undefined> {
    const [updated] = await this.db<PaymentRow>('payments')
      .where({ id: paymentId })
      .whereIn('status', ['pending', 'awaiting_verification'])
      .update({
        status: 'failed',
        verified_by: verifiedBy,
        rejection_reason: reason?.trim() || 'Ditolak oleh admin via verifikasi pembayaran',
        updated_at: this.db.fn.now(),
      })
      .returning('*');
    if (!updated) throw new HttpError(409, 'Pembayaran sudah diproses.');
    return updated;
  }

  async insertWebhookLog(entry: {
    source: string;
    event_type: string;
    payment_id?: number | null;
    reservation_code?: string | null;
    payload: unknown;
    status: string;
  }): Promise<void> {
    await this.db('payment_webhook_logs').insert({
      source: entry.source.slice(0, 40),
      event_type: entry.event_type.slice(0, 60),
      payment_id: entry.payment_id ?? null,
      reservation_code: entry.reservation_code ?? null,
      payload: JSON.stringify(entry.payload ?? {}),
      status: entry.status.slice(0, 30),
    });
  }

  /** Ringkasan pemasukan (dibayar). Periode opsional (from/to, inklusif, YYYY-MM-DD). */
  async revenueSummary(
    from?: string,
    to?: string,
  ): Promise<{
    total_paid: number;
    count_paid: number;
    pending_count: number;
    by_method: Array<{ method: string; total: number; count: number }>;
  }> {
    const base = () => {
      const q = this.db<PaymentRow>('payments').where({ status: 'paid' });
      if (from) q.where('paid_at', '>=', `${from} 00:00:00`);
      if (to) q.where('paid_at', '<=', `${to} 23:59:59`);
      return q;
    };

    const agg = await base().count({ count: '*' }).sum({ total: 'amount' }).first();
    const pending = await this.db<PaymentRow>('payments')
      .whereIn('status', ['pending', 'awaiting_verification'])
      .count({ count: '*' })
      .first();
    const byMethodRows = (await base()
      .groupBy('method')
      .select('method')
      .count({ count: '*' })
      .sum({ total: 'amount' })) as unknown as Array<{
      method: string;
      count: number | string;
      total: number | string | null;
    }>;

    return {
      total_paid: Number((agg as { total?: number | string } | undefined)?.total ?? 0),
      count_paid: Number((agg as { count?: string } | undefined)?.count ?? 0),
      pending_count: Number((pending as { count?: string } | undefined)?.count ?? 0),
      by_method: byMethodRows.map((r) => ({
        method: String(r.method),
        total: Number(r.total ?? 0),
        count: Number(r.count ?? 0),
      })),
    };
  }
}

export const paymentRepository = new PaymentRepository();
