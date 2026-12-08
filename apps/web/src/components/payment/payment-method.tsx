'use client';

import { Badge } from '@/components/ui/badge';
import { formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentMethod as PaymentMethodEnum } from '@rag-salon/shared-types';

export type PaymentMethodId = PaymentMethodEnum;

export const paymentMethods = [
  {
    id: 'qris',
    label: 'QRIS',
    description:
      'Scan QRIS statis TIEN SALON berkode unik, lalu klik Konfirmasi Pembayaran untuk verifikasi bot Telegram.',
  },
  {
    id: 'transfer',
    label: 'Transfer Bank',
    description: 'Transfer ke BCA 123-456-7890 a.n. TIEN SALON lalu konfirmasi ke admin.',
  },
  {
    id: 'cash',
    label: 'Tunai di Tempat',
    description: 'Bayar langsung di kasir TIEN Salon.',
  },
] satisfies { id: PaymentMethodId; label: string; description: string }[];

type PaymentMethodProps = {
  selected: PaymentMethodId;
  onSelect: (method: PaymentMethodId) => void;
  qrDataUrl?: string | null;
  loadingQr?: boolean;
  nmid?: string;
  merchantName?: string;
  payableAmount?: number;
  uniqueCode?: number;
};

export function PaymentMethod({
  selected,
  onSelect,
  qrDataUrl,
  loadingQr = false,
  nmid = 'ID1026562587471',
  merchantName = 'TIEN SALON',
  payableAmount,
  uniqueCode,
}: PaymentMethodProps) {
  return (
    <div className="payment-method-grid">
      {paymentMethods.map((method) => (
        <button
          key={method.id}
          type="button"
          className={cn(
            'payment-method-card',
            selected === method.id && 'payment-method-card--active',
          )}
          onClick={() => onSelect(method.id)}
        >
          <span>{method.label}</span>
          <p>{method.description}</p>
          {selected === method.id ? <Badge>Dipilih</Badge> : null}
        </button>
      ))}
      {selected === 'qris' ? (
        <div className="payment-method-card payment-method-card--qr">
          <div className="text-center space-y-1">
            <span className="block text-sm font-bold">{merchantName}</span>
            <p className="text-xs">NMID: {nmid}</p>
          </div>
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`Kode QRIS ${merchantName}`} width={280} height={280} />
          ) : (
            <div className="py-10 text-sm text-center opacity-75">
              {loadingQr ? 'Menyiapkan QRIS TIEN SALON...' : 'Memuat kode QRIS...'}
            </div>
          )}
          {typeof payableAmount === 'number' && payableAmount > 0 ? (
            <div className="text-center text-xs space-y-0.5">
              <p>
                Nominal Transfer: <strong>{formatRupiah(payableAmount)}</strong>
              </p>
              {uniqueCode ? <p>Sudah termasuk kode unik +{uniqueCode}</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
