import { formatDate, formatRupiah } from '@/lib/format';
import {
  BOOKING_LABEL,
  type InvoiceReservation,
  payableTotal,
  paymentLabel,
} from '@/lib/reservation-view';

type InvoicePaperProps = {
  reservation: InvoiceReservation;
};

export function InvoicePaper({ reservation }: InvoicePaperProps) {
  const { payment } = reservation;
  const { label, tone } = paymentLabel(reservation);

  return (
    <article className="invoice-paper" aria-label={`Invoice ${reservation.id}`}>
      <div className="invoice-paper__top">
        <div>
          <h2>Invoice</h2>
          <p>{reservation.id}</p>
        </div>
        <img src="/logo.svg" alt="TIEN SALON" width={64} height={30} />
      </div>
      <dl className="invoice-facts">
        {reservation.accessCode ? (
          <>
            <dt>Kode reservasi</dt>
            <dd>
              <strong>{reservation.accessCode}</strong>
            </dd>
          </>
        ) : null}
        {reservation.customerName ? (
          <>
            <dt>Untuk</dt>
            <dd>{reservation.customerName}</dd>
          </>
        ) : null}
        <dt>Kunjungan</dt>
        <dd>
          {formatDate(reservation.date)}, {reservation.time} WIB
        </dd>
        <dt>Reservasi</dt>
        <dd>{BOOKING_LABEL[reservation.status]}</dd>
        <dt>Pembayaran</dt>
        <dd className={`resv-status resv-status--${tone}`}>{label}</dd>
        {payment?.status === 'paid' && payment.paidAt ? (
          <>
            <dt>Dibayar</dt>
            <dd>{formatDate(payment.paidAt)}</dd>
          </>
        ) : null}
      </dl>
      <table className="invoice-bill">
        <tbody>
          {reservation.items.map((item) => (
            <tr key={item.serviceId}>
              <th scope="row">{item.serviceName}</th>
              <td>{formatRupiah(item.price)}</td>
            </tr>
          ))}
          {payment?.uniqueCode ? (
            <tr>
              <th scope="row">Kode unik QRIS</th>
              <td>{formatRupiah(payment.uniqueCode)}</td>
            </tr>
          ) : null}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td>{formatRupiah(payableTotal(reservation))}</td>
          </tr>
        </tfoot>
      </table>
      {reservation.accessCode ? (
        <p className="invoice-paper__foot">
          Cek status di tiensalon.my.id/reservation/check dengan kode reservasi di atas.
        </p>
      ) : null}
      <p className="invoice-paper__foot">
        TIEN SALON, Jl. Raya Rajapolah, Pukes, Rajapolah, Kab. Tasikmalaya 46155
      </p>
    </article>
  );
}
