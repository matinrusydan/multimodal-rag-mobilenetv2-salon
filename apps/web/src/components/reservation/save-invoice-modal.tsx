'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';

import { InvoicePaper } from '@/components/reservation/invoice-paper';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { formatDate, formatRupiah } from '@/lib/format';
import { type InvoiceReservation, payableTotal, paymentLabel } from '@/lib/reservation-view';

const PRINT_CLASS = 'printing-invoice';

function printInvoice(invoiceNumber: string) {
  const previousTitle = document.title;
  const restore = () => {
    document.title = previousTitle;
    document.body.classList.remove(PRINT_CLASS);
  };
  // Browsers suggest the page title as the PDF file name.
  document.title = `${invoiceNumber} TIEN SALON`;
  document.body.classList.add(PRINT_CLASS);
  window.addEventListener('afterprint', restore, { once: true });
  window.print();
}

type SaveInvoiceModalProps = {
  reservation: InvoiceReservation;
  open: boolean;
  onClose: () => void;
  /** Guests lose access without the code, so they must copy or save it first. */
  required?: boolean;
  onSaved?: () => void;
};

export function SaveInvoiceModal({
  reservation,
  open,
  onClose,
  required = false,
  onSaved,
}: SaveInvoiceModalProps) {
  const [saved, setSaved] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const locked = required && !saved;
  const { accessCode } = reservation;
  const { label, tone } = paymentLabel(reservation);

  const markSaved = () => {
    setSaved(true);
    onSaved?.();
  };

  const copyCode = async () => {
    if (!accessCode) return;
    try {
      await navigator.clipboard.writeText(accessCode);
      setCopyState('copied');
      markSaved();
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <>
      <Modal
        open={open}
        onOpenChange={(next) => {
          if (!next && !locked) onClose();
        }}
        dismissible={!locked}
        title={accessCode ? 'Simpan invoice dan kodemu' : 'Simpan invoice'}
        className="invoice-modal"
        footer={
          <Button variant="outline" disabled={locked} onClick={onClose}>
            {required ? 'Lanjut' : 'Tutup'}
          </Button>
        }
      >
        <div className="invoice-modal__body">
          {accessCode ? (
            <>
              <p>
                Pakai kode ini untuk mengecek status, melanjutkan pembayaran, atau membuka lagi
                invoicemu.
              </p>
              <div className="invoice-code">
                <span>Kode reservasi</span>
                <strong>{accessCode}</strong>
              </div>
            </>
          ) : null}
          <dl className="invoice-facts">
            <dt>Nomor invoice</dt>
            <dd>{reservation.id}</dd>
            <dt>Kunjungan</dt>
            <dd>
              {formatDate(reservation.date)}, {reservation.time} WIB
            </dd>
            <dt>Total</dt>
            <dd>{formatRupiah(payableTotal(reservation))}</dd>
            <dt>Pembayaran</dt>
            <dd className={`resv-status resv-status--${tone}`}>{label}</dd>
          </dl>
          <div className="invoice-modal__actions">
            {accessCode ? (
              <Button type="button" variant="outline" onClick={() => void copyCode()}>
                {copyState === 'copied' ? 'Kode disalin' : 'Salin kode'}
              </Button>
            ) : null}
            <Button
              type="button"
              onClick={() => {
                printInvoice(reservation.id);
                markSaved();
              }}
            >
              Simpan invoice (PDF)
            </Button>
          </div>
          <output className="invoice-modal__hint">
            {copyState === 'failed'
              ? 'Kode tidak bisa disalin di browser ini. Simpan invoicenya saja.'
              : locked
                ? 'Salin kode atau simpan invoice dulu. Tanpa kode ini, reservasimu tidak bisa dicek sendiri.'
                : null}
          </output>
        </div>
      </Modal>
      {open
        ? createPortal(
            <div className="invoice-print">
              <InvoicePaper reservation={reservation} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
