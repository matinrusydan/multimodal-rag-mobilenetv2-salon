import type { PaymentMethodId } from '@/components/payment/payment-method';

const instructions: Record<PaymentMethodId, string[]> = {
  qris: [
    'Buka aplikasi m-banking atau e-wallet yang mendukung QRIS.',
    'Pindai kode QRIS TIEN SALON yang tampil pada halaman ini.',
    'Pastikan nominal transfer sesuai hingga 3 digit kode unik terakhir.',
    'Klik tombol Konfirmasi Pembayaran agar notifikasi verifikasi dikirim ke Bot Telegram admin TIEN Salon.',
  ],
  transfer: [
    'Transfer ke BCA 123-456-7890.',
    'Nama rekening TIEN SALON dengan nominal tepat sesuai tagihan.',
    'Klik tombol Konfirmasi Pembayaran agar admin memverifikasi transaksi Anda.',
  ],
  cash: [
    'Siapkan nominal tunai sesuai total tagihan.',
    'Bayar langsung di kasir TIEN Salon.',
    'Klik tombol Konfirmasi Pembayaran untuk mencatat konfirmasi pesanan.',
  ],
};

type PaymentInstructionsProps = {
  method: PaymentMethodId;
};

export function PaymentInstructions({ method }: PaymentInstructionsProps) {
  return (
    <div className="payment-instructions">
      <h2>Instruksi Pembayaran QRIS &amp; Verifikasi</h2>
      <ol>
        {instructions[method].map((instruction) => (
          <li key={instruction}>{instruction}</li>
        ))}
      </ol>
    </div>
  );
}
