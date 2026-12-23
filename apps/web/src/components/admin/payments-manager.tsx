'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { QrCode } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/use-auth';

import { DataTable } from '@/components/ui/data-table';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Tag } from '@/components/ui/tag';
import type { PaymentItem } from '@/lib/admin-api';
import { formatRupiah } from '@/lib/format';

const STATUS_TONE: Record<string, 'green' | 'red' | 'blue' | 'slate' | 'cyan'> = {
  paid: 'green',
  awaiting_verification: 'blue',
  pending: 'slate',
  failed: 'red',
  cancelled: 'red',
};

const STATUS_LABEL: Record<string, string> = {
  paid: 'Lunas',
  awaiting_verification: 'Menunggu Verifikasi',
  pending: 'Pending QR',
  failed: 'Ditolak / Gagal',
  cancelled: 'Batal',
};

interface PaymentSummary {
  totalPaid: number;
  countPaid: number;
  pendingCount: number;
}

export function PaymentsManager() {
  const params = useSearchParams();
  const { user } = useAuth();
  const canManage =
    user?.type === 0 ||
    user?.permissions.some((p) => ['*', 'payments.manage', 'payments.*'].includes(p));
  const [rows, setRows] = useState<PaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>(params.get('status') || 'all');
  const [search, setSearch] = useState<string>(params.get('search') || '');
  const [period, setPeriod] = useState({
    from: params.get('from') || '',
    to: params.get('to') || '',
  });
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/payments/summary', { cache: 'no-store' });
      if (!res.ok) return;
      const b = (await res.json()) as { data?: PaymentSummary };
      if (b?.data) setSummary(b.data);
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        limit: String(pageSize),
      });
      if (statusFilter && statusFilter !== 'all') {
        params.set('status', statusFilter);
      }
      if (period.from && period.to) {
        params.set('from', period.from);
        params.set('to', period.to);
      }
      if (search.trim()) {
        params.set('search', search.trim());
      }

      const res = await fetch(`/api/admin/payments?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) {
        const b = (await res.json().catch(() => null)) as {
          detail?: string;
          title?: string;
        } | null;
        throw new Error(b?.detail ?? b?.title ?? 'Gagal memuat data pembayaran.');
      }
      const b = (await res.json()) as {
        data?: {
          items?: PaymentItem[];
          total?: number;
        };
      };
      setRows(b?.data?.items ?? []);
      setTotal(b?.data?.total ?? 0);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, statusFilter, search, period]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  return (
    <section className="admin-panel ops-payments">
      <div className="admin-panel__toolbar">
        <h1>Pembayaran</h1>
        {canManage && (
          <Link href="/admin/payments/qris" className="ops-primary">
            <QrCode size={17} />
            Atur QRIS
          </Link>
        )}
      </div>

      {summary && !period.from ? (
        <div className="ops-stats">
          <div className="p-4 rounded-xl border border-rose-100 bg-rose-50/40">
            <p className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-1">
              Total diterima
            </p>
            <p className="text-xl font-bold text-gray-900">{formatRupiah(summary.totalPaid)}</p>
            <p className="text-xs text-gray-500 mt-1">{summary.countPaid} transaksi berhasil</p>
          </div>
          <div className="p-4 rounded-xl border border-amber-100 bg-amber-50/40">
            <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider mb-1">
              Menunggu
            </p>
            <p className="text-xl font-bold text-gray-900">{summary.pendingCount}</p>
            <p className="text-xs text-gray-500 mt-1">Pembayaran atau verifikasi</p>
          </div>
          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50">
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
              Lunas
            </p>
            <p className="text-xl font-bold text-gray-900">{summary.countPaid}</p>
            <p className="text-xs text-gray-500 mt-1">Transaksi</p>
          </div>
        </div>
      ) : null}

      <div className="ops-heading">
        <h2>Transaksi</h2>
        {period.from && (
          <button
            className="salon-link"
            type="button"
            onClick={() => {
              setPeriod({ from: '', to: '' });
              setPage(1);
            }}
          >
            {period.from} – {period.to} ×
          </button>
        )}
        <input
          type="text"
          placeholder="Cari kode / pelanggan / reservasi..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="admin-input max-w-xs"
        />

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="admin-inline-select"
        >
          <option value="all">Semua Status</option>
          <option value="awaiting_verification">Menunggu Verifikasi</option>
          <option value="pending">Belum dibayar</option>
          <option value="paid">Lunas</option>
          <option value="failed">Gagal / Ditolak</option>
        </select>
      </div>

      {error ? <p className="text-red-500 text-sm font-semibold mb-3">{error}</p> : null}

      {loading && rows.length === 0 ? (
        <LoadingSpinner label="Memuat pembayaran..." />
      ) : (
        <DataTable<PaymentItem>
          rows={rows}
          rowKey={(r) => r.id}
          loading={loading}
          emptyText="Belum ada transaksi pembayaran."
          pagination={{
            page,
            pageSize,
            total,
            onPageChange: setPage,
            onPageSizeChange: (s) => {
              setPageSize(s);
              setPage(1);
            },
          }}
          columns={[
            {
              key: 'code',
              label: 'Kode Pembayaran',
              render: (r) => <code className="font-semibold">{r.code}</code>,
            },
            {
              key: 'reservationCode',
              label: 'Kode Reservasi',
              render: (r) => <code>{r.reservationCode || '-'}</code>,
            },
            {
              key: 'serviceNames',
              label: 'Layanan',
              render: (r) => <span className="text-sm text-gray-700">{r.serviceNames || '-'}</span>,
            },
            {
              key: 'customer',
              label: 'Pelanggan',
              render: (r) => (
                <div>
                  <div className="font-medium text-gray-900">{r.customerName || '-'}</div>
                  {r.customerEmail ? (
                    <div className="text-xs text-gray-500">{r.customerEmail}</div>
                  ) : null}
                  {r.customerPhone ? (
                    <div className="text-xs text-gray-500">{r.customerPhone}</div>
                  ) : null}
                </div>
              ),
            },
            {
              key: 'method',
              label: 'Metode',
              render: (r) => (
                <span className="uppercase text-xs font-semibold">{r.method || '-'}</span>
              ),
            },
            {
              key: 'amount',
              label: 'Nominal',
              render: (r) => <span className="font-semibold">{formatRupiah(r.amount)}</span>,
            },
            {
              key: 'status',
              label: 'Status',
              render: (r) => (
                <div className="space-y-1">
                  <Tag tone={STATUS_TONE[r.status] ?? 'slate'}>
                    {STATUS_LABEL[r.status] ?? r.status}
                  </Tag>
                  {r.verifiedBy ? (
                    <div className="text-[11px] text-gray-500">{r.verifiedBy}</div>
                  ) : null}
                </div>
              ),
            },
            {
              key: 'paidAt',
              label: 'Waktu Lunas',
              render: (r) => (
                <span className="text-xs text-gray-600">
                  {r.paidAt ? new Date(r.paidAt).toLocaleString('id-ID') : '-'}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Aksi',
              render: (r) => {
                if (r.status !== 'pending' && r.status !== 'awaiting_verification') {
                  return <span className="text-xs text-gray-400">Selesai</span>;
                }
                const isBusy = busyId === r.id;
                const handleAction = async (action: 'verify' | 'reject') => {
                  const question =
                    action === 'verify' ? 'Dana sudah masuk? Tandai lunas' : 'Tolak pembayaran';
                  if (
                    !window.confirm(
                      question + ' ' + r.code + ' sebesar ' + formatRupiah(r.amount) + '?',
                    )
                  )
                    return;
                  setBusyId(r.id);
                  setError('');
                  try {
                    const res = await fetch(`/api/admin/payments/admin/${r.id}/${action}`, {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body:
                        action === 'reject'
                          ? JSON.stringify({ reason: 'Ditolak admin dasbor' })
                          : '{}',
                    });
                    if (!res.ok) {
                      const b = (await res.json().catch(() => null)) as {
                        detail?: string;
                        title?: string;
                      } | null;
                      throw new Error(b?.detail ?? b?.title ?? 'Gagal memperbarui pembayaran.');
                    }
                    await Promise.all([load(), loadSummary()]);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusyId(null);
                  }
                };
                return (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction('verify')}
                      className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction('reject')}
                      className="rounded-md border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Tolak
                    </button>
                  </div>
                );
              },
            },
          ]}
        />
      )}
    </section>
  );
}
