'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { adminRequest } from '@/lib/admin-api';
import { formatRupiah } from '@/lib/format';

interface Merchant {
  merchantName: string;
  nmid: string;
  payload: string;
  webhookConfigured: boolean;
  telegramConfigured: boolean;
  updatedAt: string | null;
}
interface Preview {
  amount: number;
  crc: string;
  qrDataUrl: string;
}
const path = 'payments/admin/qris-config';
export default function QrisPage() {
  const [data, setData] = useState<Merchant>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [secret, setSecret] = useState('');
  const [amount, setAmount] = useState('150123');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    adminRequest<Merchant>(path, { signal: ctrl.signal })
      .then(setData)
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      });
    return () => ctrl.abort();
  }, []);
  function change(field: keyof Pick<Merchant, 'merchantName' | 'payload' | 'nmid'>, value: string) {
    if (data) setData({ ...data, [field]: value });
    setPreview(undefined);
    setNotice('');
    setError('');
  }
  async function submit(save: boolean) {
    if (busy || !data) return;
    setBusy(true);
    setNotice('');
    setError('');
    const { merchantName, nmid, payload } = data;
    try {
      if (!save) {
        setPreview(
          await adminRequest<Preview>('payments/admin/qris-preview', {
            method: 'POST',
            body: JSON.stringify({ merchantName, nmid, payload, amount: Number(amount) }),
          }),
        );
      } else if (
        preview &&
        window.confirm(
          'Terapkan QRIS ' +
            merchantName +
            ' (' +
            nmid +
            ') pada tagihan baru?' +
            (secret ? ' Secret webhook QRIS juga akan diganti.' : ''),
        )
      ) {
        const saved = await adminRequest<Merchant>(path, {
          method: 'PUT',
          body: JSON.stringify({
            merchantName,
            nmid,
            payload,
            ...(secret ? { webhookSecret: secret } : {}),
          }),
        });
        setData(saved);
        setSecret('');
        setNotice('QRIS disimpan untuk tagihan baru.');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="ops">
      <header className="ops-heading">
        <h1>QRIS dinamis</h1>
        <Link className="salon-link" href="/admin/payments">
          Kembali ke pembayaran
        </Link>
      </header>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data ? (
        !error && <p role="status">Memuat konfigurasi…</p>
      ) : (
        <div className="ops-grid">
          <section className="ops-card">
            <h2>QRIS statis</h2>
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(Boolean(preview));
              }}
            >
              <fieldset disabled={busy} className="admin-form">
                <label className="admin-form__field">
                  Nama merchant
                  <input
                    value={data.merchantName}
                    maxLength={25}
                    required
                    onChange={(e) => change('merchantName', e.target.value)}
                  />
                </label>
                <label className="admin-form__field">
                  NMID
                  <input
                    value={data.nmid}
                    placeholder="ID…"
                    pattern="ID[0-9]{10,18}"
                    required
                    onChange={(e) => change('nmid', e.target.value)}
                  />
                </label>
                <label className="admin-form__field admin-form__field--full">
                  String payload EMVCo
                  <textarea
                    rows={5}
                    maxLength={1200}
                    required
                    spellCheck={false}
                    value={data.payload}
                    onChange={(e) => change('payload', e.target.value)}
                  />
                </label>
                <label className="admin-form__field admin-form__field--full">
                  Webhook Secret QRIS
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      data.webhookConfigured
                        ? 'Sudah diatur. Kosongkan jika tidak diganti.'
                        : 'Minimal 16 karakter'
                    }
                    minLength={16}
                    maxLength={256}
                    value={secret}
                    onChange={(e) => {
                      setSecret(e.target.value);
                      setNotice('');
                    }}
                  />
                  <small>Gunakan header X-Webhook-Secret untuk notifikasi pembayaran.</small>
                </label>
                <label className="admin-form__field admin-form__field--full">
                  Nominal uji (Rp)
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    required
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setPreview(undefined);
                      setNotice('');
                    }}
                  />
                </label>
              </fieldset>
              <footer>
                <Button size="sm" type="submit" disabled={busy}>
                  {busy ? 'Memproses…' : preview ? 'Simpan QRIS' : 'Periksa dan pratinjau'}
                </Button>
              </footer>
            </form>
          </section>
          <div className="ops-stack">
            <section className="ops-card">
              <h2>Pratinjau QRIS</h2>
              {preview ? (
                <div className="ops-qr">
                  <img
                    alt="QR uji tanpa transaksi"
                    width={186}
                    height={186}
                    src={preview.qrDataUrl}
                  />
                  <strong>{formatRupiah(preview.amount)}</strong>
                  <small>Checksum {preview.crc} · Tanpa transaksi</small>
                  <p>
                    {data.merchantName} · {data.nmid}
                  </p>
                </div>
              ) : (
                <p className="ops-empty">Periksa data merchant untuk melihat QR uji.</p>
              )}
            </section>
            <section className="ops-card">
              <h2>Webhook</h2>
              <p className="ops-endpoint">
                Notifikasi QRIS
                <code>https://tiensalon.my.id/api/payments/webhook/qris-notification</code>
              </p>
              <p className="ops-endpoint">
                @tiensalon_bot ·{' '}
                {data.telegramConfigured ? 'Konfigurasi tersedia' : 'Belum dikonfigurasi'}
                <code>https://tiensalon.my.id/api/telegram/webhook</code>
              </p>
              <small>Secret Telegram dikelola terpisah di Vercel.</small>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
