'use client';
import { useEffect, useState, type ReactElement } from 'react';
import Link from 'next/link';
import { Download, ArrowRight, ChevronRight, Clock, CheckCircle2 } from 'lucide-react';
import { adminRequest, type ServiceItem } from '@/lib/admin-api';
import { formatRupiah as rp } from '@/lib/format';
type Visit = {
  code: string;
  customer: string;
  total: number;
  day: string;
  time: string;
  status: string;
  reservation: string;
  payment: string | null;
  amount: number | null;
  items: { name: string; price: number; category: string }[];
};
const statuses: Record<string, string> = {
  awaiting_verification: 'Perlu verifikasi',
  pending: 'Belum dibayar',
  unpaid: 'Tanpa tagihan',
  paid: 'Lunas',
  failed: 'Ditolak',
  expired: 'Kedaluwarsa',
};
const dayShift = (day: string, offset: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
const dateLabel = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  });
const income = (visits: Visit[]) =>
  visits.reduce((sum, v) => sum + (v.status === 'paid' ? v.total : 0), 0);
function overview(visits: Visit[]) {
  return [
    visits.length,
    rp(income(visits)),
    visits.filter((v) => v.status === 'paid').length,
    visits.filter((v) => v.status === 'awaiting_verification').length,
  ];
}
function breakdown(visits: Visit[], by: 'name' | 'category', revenue: boolean, labels: string[]) {
  const values = new Map<string, number>(labels.map((label) => [label, 0]));
  for (const v of visits) {
    if (revenue && v.status !== 'paid') continue;
    const used = new Set<string>();
    for (const i of v.items) {
      if (!revenue && used.has(i[by])) continue;
      used.add(i[by]);
      values.set(i[by], (values.get(i[by]) ?? 0) + (revenue ? i.price : 1));
    }
  }
  const total = revenue ? income(visits) : visits.length;
  return values.size ? (
    [...values.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, n]) => (
        <div className="ops-rank" key={label}>
          <div>
            <strong>{label}</strong>
            <span>{revenue ? rp(n) : n}</span>
          </div>
          <div>
            <i style={{ width: Math.min(100, (100 * n) / (total || 1)) + '%' }} />
          </div>
        </div>
      ))
  ) : (
    <p className="ops-empty">Belum ada data untuk periode ini.</p>
  );
}
function exportCsv(visits: Visit[], start: string, end: string) {
  const rows = [
    ['Tanggal reservasi', 'Kode', 'Pembayaran', 'Status', 'Harga layanan', 'Pemasukan layanan'],
    ...visits.map((v) => [
      v.day,
      v.code,
      v.payment ?? '',
      statuses[v.status] ?? v.status,
      String(v.total),
      String(income([v])),
    ]),
  ];
  const text = rows
    .map((row) => row.map((c) => '"' + c.replaceAll('"', '""') + '"').join(';'))
    .join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'TIEN-' + start + '-' + end + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const axisFormat = new Intl.NumberFormat('id-ID', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'Asia/Jakarta' });
export function AdminStats({ report = false }: { report?: boolean }): ReactElement {
  const [end, setEnd] = useState(() =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date()),
  );
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Visit[]>();
  const [catalog, setCatalog] = useState<{ services: string[]; categories: string[] }>({
    services: [],
    categories: [],
  });
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [revenue, setRevenue] = useState(true);
  const [selected, setSelected] = useState('');
  const start = dayShift(end, 1 - days);
  useEffect(() => {
    if (!report) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    // Historical rows still carry their own names if catalog access is unavailable.
    Promise.all([
      adminRequest<{ items: ServiceItem[] }>('services/admin/all?all=1', options).catch(() => null),
      adminRequest<{ name: string }[]>('services/admin/categories', options).catch(() => null),
    ]).then(([services, categories]) => {
      if (controller.signal.aborted) return;
      setCatalog({
        services:
          services?.items?.filter((service) => service.isActive).map((service) => service.name) ??
          [],
        categories: categories?.map((category) => category.name) ?? [],
      });
    });
    return () => controller.abort();
  }, [report]);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setSelected('');
    setFailed(false);
    adminRequest<Visit[]>('payments/admin/dashboard?end=' + end + '&days=' + days, {
      signal: controller.signal,
    })
      .then((v) => {
        if (!controller.signal.aborted) setData(v);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [days, end, attempt]);
  const rows = (data ?? []).filter((v) => v.day >= start);
  const baseline = (data ?? []).filter((v) => v.day < start);
  const date = selected || end;
  const onDay = (d: string) => (data ?? []).filter((v) => v.day === d);
  const visits = report ? rows : onDay(date);
  const prior = report ? baseline : onDay(dayShift(date, -1));
  const previous = overview(prior),
    today = overview(visits);
  const verify = visits.filter((v) => v.status === 'awaiting_verification');
  const paymentUrl =
    '/admin/payments?from=' + (report ? start : date) + '&to=' + (report ? end : date);
  function plot(money: boolean): ReactElement {
    const metric = (rs: Visit[]) => (money ? income(rs) : rs.length);
    const columns = Array.from({ length: days }, (_, i) => {
      const day = dayShift(start, i);
      return { day, value: metric(onDay(day)), before: metric(onDay(dayShift(day, -days))) };
    });
    const step = Math.ceil(
      Math.max(...columns.map((c) => (report ? Math.max(c.value, c.before) : c.value))) / 4,
    );
    const max = step * 4 || 1;
    const amount = (v: number) => (money ? rp(v) : String(v));
    const title = report ? 'Tren harian' : money ? 'Pemasukan layanan' : 'Jumlah reservasi';
    return (
      <section className={'ops-card ops-trend' + (money ? '' : ' ops-trend--visits')}>
        <header>
          <h2>{title}</h2>
          {report ? (
            <div className="ops-segment">
              {['Pemasukan', 'Reservasi'].map((s, i) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={revenue === (i === 0)}
                  onClick={() => setRevenue(i === 0)}
                >
                  {s}
                </button>
              ))}
            </div>
          ) : (
            <Link className="salon-link" href={money ? '/admin/reports' : '/admin/reservations'}>
              {money ? 'Laporan' : 'Jadwal'} <ArrowRight size={15} />
            </Link>
          )}
        </header>
        <div className="ops-legend">
          <strong>{amount(metric(rows))}</strong>
          <span>
            {dateLabel(start)} – {dateLabel(end)}
          </span>
          {report && (
            <span className="ops-comparison">
              {dateLabel(dayShift(start, -days))} – {dateLabel(dayShift(start, -1))}
            </span>
          )}
        </div>
        <div className="ops-chart" role="group" aria-label={title}>
          <div className="ops-axis" aria-hidden="true">
            {[4, 3, 2, 1, 0].map((tick) => (
              <span key={tick}>
                {tick === 0 ? '0' : step ? axisFormat.format(tick * step) : ''}
              </span>
            ))}
          </div>
          <div className="ops-plot">
            {!step && (
              <span className="ops-no-values">
                {money ? 'Belum ada pemasukan' : 'Belum ada reservasi'}
              </span>
            )}
            {columns.map((c, i) => {
              const label =
                dateLabel(c.day) +
                ' · ' +
                amount(c.value) +
                (report ? ' · sebelumnya ' + amount(c.before) : '');
              const interval = Math.max(1, Math.ceil((days - 1) / 6));
              const showLabel =
                i === days - 1 ||
                (i % interval === 0 && days - 1 - i >= Math.max(1, Math.floor(interval / 2)));
              return (
                <button
                  key={c.day}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={c.day === date}
                  onClick={() => setSelected(c.day)}
                >
                  {report && <i style={{ height: (c.before / max) * 100 + '%' }} />}
                  <b style={{ height: (c.value / max) * 100 + '%' }} />
                  {!c.value && <span className="ops-zero" aria-hidden="true" />}
                  {showLabel && (
                    <span className="ops-tick">
                      {days <= 7 ? weekday.format(new Date(c.day + 'T00:00:00Z')) + ' ' : ''}
                      {Number(c.day.slice(-2))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {report && (
          <small aria-live="polite">
            {dateLabel(date)} · {amount(metric(onDay(date)))} dibanding{' '}
            {amount(metric(onDay(dayShift(date, -days))))}
          </small>
        )}
      </section>
    );
  }
  return (
    <section className="ops ops-dashboard">
      <header className="ops-heading">
        <h1>{report ? 'Laporan' : 'Ringkasan'}</h1>
        <div className="ops-actions">
          {report && (
            <select
              className="admin-inline-select"
              aria-label="Rentang laporan"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {[3, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n} hari
                </option>
              ))}
            </select>
          )}
          <input
            aria-label={report ? 'Tanggal akhir' : 'Tanggal jadwal'}
            type="date"
            min="2001-01-01"
            max="2099-12-31"
            value={end}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) setEnd(e.target.value);
            }}
          />
          {report && (
            <button
              type="button"
              className="ops-primary"
              onClick={() => exportCsv(rows, start, end)}
              disabled={!rows.length || !data}
            >
              <Download size={16} />
              Unduh CSV
            </button>
          )}
        </div>
      </header>
      {failed ? (
        <p role="alert">
          Data belum dapat dimuat.{' '}
          <button type="button" className="salon-link" onClick={() => setAttempt(attempt + 1)}>
            Coba lagi
          </button>
        </p>
      ) : !data ? (
        <p role="status">Memuat data salon…</p>
      ) : (
        <>
          <p className="ops-caption">
            {report
              ? 'Tanggal reservasi ' + dateLabel(start) + ' – ' + dateLabel(end)
              : 'Jadwal ' + dateLabel(date) + ' WIB'}{' '}
            · Pemasukan layanan tanpa kode unik
          </p>
          <div className="ops-stats">
            {['Reservasi', 'Pemasukan', 'Lunas', 'Perlu verifikasi'].map((label, i) => {
              const content = (
                <>
                  <span>{label}</span>
                  <strong>{today[i]}</strong>
                  <small>
                    {i === 3
                      ? 'Tagihan ' + rp(verify.reduce((sum, v) => sum + (v.amount ?? 0), 0))
                      : (report ? 'Periode lalu' : 'Sehari sebelumnya') + ' · ' + previous[i]}
                  </small>
                </>
              );
              return i === 3 ? (
                <Link
                  className={verify.length ? 'ops-warning' : ''}
                  key={label}
                  href={paymentUrl + '&status=awaiting_verification'}
                >
                  {content}
                </Link>
              ) : (
                <div key={label}>{content}</div>
              );
            })}
          </div>
          <div className="ops-grid ops-dashboard-grid">
            {report ? (
              <>
                {plot(revenue)}
                <section className="ops-card ops-pay-state">
                  <header>
                    <h2>Status pembayaran</h2>
                    <Link className="salon-link" href={paymentUrl}>
                      Pembayaran <ArrowRight size={15} />
                    </Link>
                  </header>
                  {Object.entries(statuses).map(([key, label]) => {
                    const count = rows.filter((v) => v.status === key).length;
                    return (
                      <div className="ops-state-row" key={key}>
                        <span>{label}</span>
                        <div aria-hidden="true">
                          <i style={{ width: (100 * count) / (rows.length || 1) + '%' }} />
                        </div>
                        <strong>{count}</strong>
                      </div>
                    );
                  })}
                </section>
                <section className="ops-card">
                  <h2>Per kategori</h2>
                  {breakdown(rows, 'category', revenue, catalog.categories)}
                </section>
                <section className="ops-card">
                  <h2>Per layanan</h2>
                  {breakdown(rows, 'name', revenue, catalog.services)}
                </section>
              </>
            ) : (
              <>
                {plot(true)}
                {plot(false)}
                <section className="ops-card">
                  <header>
                    <h2>Jadwal reservasi</h2>
                    <Link className="salon-link" href="/admin/reservations">
                      Lihat semua
                    </Link>
                  </header>
                  {visits.map((v) => (
                    <Link
                      key={v.code}
                      href={
                        v.payment
                          ? '/admin/payments?search=' + encodeURIComponent(v.payment)
                          : '/admin/reservations'
                      }
                      className="ops-row"
                    >
                      <time>{v.time}</time>
                      <strong>
                        {v.customer}
                        <small>{v.items.map((i) => i.name).join(', ')}</small>
                      </strong>
                      <span
                        className={
                          'ops-tag ' + (v.status === 'awaiting_verification' ? 'ops-warning' : '')
                        }
                      >
                        {v.status === 'paid' ? <CheckCircle2 size={14} /> : <Clock size={14} />}
                        {v.reservation === 'cancelled'
                          ? 'Dibatalkan'
                          : (statuses[v.status] ?? v.status)}
                      </span>
                      <ChevronRight size={14} />
                    </Link>
                  ))}
                  {!visits.length && (
                    <p className="ops-empty">Belum ada reservasi pada tanggal ini.</p>
                  )}
                </section>

                <section className="ops-card">
                  <header>
                    <h2>Perlu verifikasi</h2>
                    <Link
                      className="salon-link"
                      href="/admin/payments?status=awaiting_verification"
                    >
                      Semua tanggal
                    </Link>
                  </header>
                  {verify.map((v) => (
                    <Link
                      href={'/admin/payments?search=' + encodeURIComponent(v.payment ?? v.code)}
                      className="ops-row"
                      key={v.code}
                    >
                      <strong>
                        {v.customer}
                        <small>
                          {rp(v.amount ?? 0)} · {v.payment}
                        </small>
                      </strong>
                      Periksa <ChevronRight size={14} />
                    </Link>
                  ))}
                  {!verify.length && (
                    <p className="ops-empty">
                      Tidak ada pembayaran untuk diperiksa pada tanggal ini.
                    </p>
                  )}
                </section>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
