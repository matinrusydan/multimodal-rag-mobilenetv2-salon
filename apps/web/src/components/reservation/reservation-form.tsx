'use client';

import { useRouter } from 'next/navigation';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { JAM_OPTIONS, SESSION_KEYS } from '@/lib/constants';
import {
  formatCalendarDay,
  formatDuration,
  formatRupiah,
  getTomorrowInputValue,
  getUpcomingDates,
} from '@/lib/format';
import { parseOpeningHours } from '@/lib/seo';
import {
  type TienPayment,
  type TienReservation,
  clearReservationFlow,
  readSession,
  writeSession,
} from '@/lib/session';
import { useAuth } from '@/lib/use-auth';
import { useSalonInfo } from '@/lib/use-salon-info';
import type { Service } from '@rag-salon/shared-types';

type FormState = {
  name: string;
  phone: string;
  serviceIds: number[];
  date: string;
  time: string;
  notes: string;
};

const initialState: FormState = {
  name: '',
  phone: '',
  serviceIds: [],
  date: '',
  time: '',
  notes: '',
};

const FIELD_ORDER: (keyof FormState)[] = ['serviceIds', 'date', 'time', 'name', 'phone', 'notes'];

/** `initialServices` puts the catalog in the page itself. Without it, the browser loads it. */
export function ReservationForm({ initialServices }: { initialServices?: Service[] }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const salonInfo = useSalonInfo();
  const { user } = useAuth();
  const catalogFromPage = useRef(initialServices);
  const [isInteractive, setIsInteractive] = useState(false);
  const [services, setServices] = useState<Service[]>(initialServices ?? []);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(!initialServices);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [form, setForm] = useState<FormState>(initialState);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  const preselectFromUrl = useCallback((catalog: Service[]) => {
    const slug = new URLSearchParams(window.location.search).get('service');
    const selected = catalog.find((service) => service.slug === slug);
    if (selected)
      setForm((current) => ({
        ...current,
        serviceIds: [...new Set([...current.serviceIds, selected.id])],
      }));
  }, []);

  const loadCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    setCatalogFailed(false);
    try {
      const res = await fetch('/api/services', { cache: 'no-store' });
      if (!res.ok) throw new Error('catalog');
      const body = (await res.json()) as { data: Service[] };
      setServices(body.data);
      preselectFromUrl(body.data);
    } catch {
      setCatalogFailed(true);
    } finally {
      setIsLoadingCatalog(false);
    }
  }, [preselectFromUrl]);

  useEffect(() => {
    // A finished payment means the stored reservation is done: start with an empty form.
    if (readSession<TienPayment>(SESSION_KEYS.payment)) clearReservationFlow();
    const reservation = readSession<TienReservation>(SESSION_KEYS.reservation);
    if (reservation) {
      setForm({
        name: reservation.customerName,
        phone: reservation.phone,
        serviceIds: reservation.items.map((item) => item.serviceId),
        date: reservation.date,
        time: reservation.time,
        notes: reservation.notes ?? '',
      });
    } else {
      setForm((current) => ({
        ...current,
        date: getTomorrowInputValue(),
      }));
    }

    if (catalogFromPage.current) preselectFromUrl(catalogFromPage.current);
    else void loadCatalog();
    setIsInteractive(true);
  }, [loadCatalog, preselectFromUrl]);

  const accountName = user?.name ?? '';
  const accountPhone = user?.phone ?? '';
  useEffect(() => {
    setForm((current) => ({
      ...current,
      name: current.name || accountName,
      phone: current.phone || accountPhone,
    }));
  }, [accountName, accountPhone]);

  const selectedServices = services.filter((service) => form.serviceIds.includes(service.id));
  const totalPrice = selectedServices.reduce((sum, service) => sum + service.price, 0);

  const dates = getUpcomingDates(7);
  const isOtherDate = form.date !== '' && !dates.includes(form.date);

  const isClosed = (date: string, time: string) => {
    if (!date) return false;
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );
    const hours = parseOpeningHours(salonInfo.operatingHours).find((item) =>
      item.dayOfWeek.some((day) => day.endsWith(weekday)),
    );
    return hours ? time < hours.opens || time >= hours.closes : false;
  };

  const toggleService = (id: number) => {
    setForm((current) => ({
      ...current,
      serviceIds: current.serviceIds.includes(id)
        ? current.serviceIds.filter((item) => item !== id)
        : [...current.serviceIds, id],
    }));
    setErrors((current) => ({ ...current, serviceIds: undefined }));
  };

  const updateField = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const pickDate = (date: string) => {
    updateField('date', date);
    // Closing time differs per day, so drop an hour that no longer fits.
    if (isClosed(date, form.time)) updateField('time', '');
  };

  const validate = () => {
    const nextErrors: Partial<Record<keyof FormState, string>> = {};

    if (form.name.trim().length < 2) nextErrors.name = 'Nama wajib diisi.';
    if (!form.phone.trim()) nextErrors.phone = 'Nomor WhatsApp wajib diisi.';
    else if (form.phone.replace(/\D/g, '').length < 10)
      nextErrors.phone = 'Nomor WhatsApp minimal 10 digit.';
    if (form.serviceIds.length === 0) nextErrors.serviceIds = 'Pilih minimal satu layanan.';
    if (!form.date) nextErrors.date = 'Pilih tanggal kunjungan.';
    else if (form.date < getTomorrowInputValue()) nextErrors.date = 'Pilih tanggal mulai besok.';
    if (!form.time) nextErrors.time = 'Pilih jam kunjungan.';
    else if (isClosed(form.date, form.time)) nextErrors.time = 'Salon sudah tutup di jam ini.';
    if (form.notes.length > 500) nextErrors.notes = 'Catatan maksimal 500 karakter.';

    setErrors(nextErrors);
    const first = FIELD_ORDER.find((field) => nextErrors[field]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    return !first;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          serviceIds: form.serviceIds,
          date: form.date,
          time: form.time,
          notes: form.notes || undefined,
          phone: form.phone,
          name: form.name.trim(),
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        data?: TienReservation;
        detail?: string;
        title?: string;
      } | null;

      if (!res.ok || !body?.data) {
        if (res.status === 401) {
          router.push('/auth?redirect=/reservation');
          return;
        }
        setSubmitError(body?.detail ?? body?.title ?? 'Gagal membuat reservasi.');
        return;
      }

      const reservation = body.data;
      writeSession(SESSION_KEYS.reservation, {
        ...reservation,
        customerName: form.name.trim(),
        email: user?.email ?? '',
        phone: form.phone,
      });
      router.push('/reservation/summary');
    } catch {
      setSubmitError('Terjadi kesalahan jaringan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingCatalog) {
    return <LoadingSpinner label="Memuat katalog layanan..." />;
  }

  if (catalogFailed) {
    return (
      <div className="resv-blank" role="alert">
        <h2>Katalog belum bisa dimuat</h2>
        <p>Periksa koneksi internetmu, lalu coba lagi.</p>
        <Button type="button" onClick={() => void loadCatalog()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  const invalid = (field: keyof FormState) =>
    errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${field}-error` } : {};
  const groupError = (field: keyof FormState) =>
    errors[field] ? (
      <p id={`${field}-error`} className="form-field__error">
        {errors[field]}
      </p>
    ) : null;

  const summary = [
    form.date
      ? formatCalendarDay(form.date, { weekday: 'short', day: 'numeric', month: 'short' })
      : '',
    form.time ? form.time.replace(':', '.') : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    // Inert until the page script runs: a plain browser submit would put the phone number in the URL.
    <form
      ref={formRef}
      className="booking"
      onSubmit={handleSubmit}
      noValidate
      inert={!isInteractive}
    >
      <fieldset className="booking-group" {...invalid('serviceIds')}>
        <legend>Layanan</legend>
        <div className="booking-services">
          {services.map((service) => (
            <label key={service.id} className="booking-service">
              <input
                type="checkbox"
                name="serviceIds"
                checked={form.serviceIds.includes(service.id)}
                onChange={() => toggleService(service.id)}
              />
              <span>
                {service.name}
                <small>{formatDuration(service.durationMin)}</small>
              </span>
              <span className="booking-service__price">{formatRupiah(service.price)}</span>
            </label>
          ))}
        </div>
        {groupError('serviceIds')}
      </fieldset>

      <fieldset className="booking-group" {...invalid('date')}>
        <legend>Tanggal</legend>
        <div className="booking-dates">
          {dates.map((date) => (
            <label key={date} className="booking-pick">
              <input
                type="radio"
                name="date"
                value={date}
                aria-label={formatCalendarDay(date, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
                checked={form.date === date}
                onChange={() => pickDate(date)}
              />
              <small>{formatCalendarDay(date, { weekday: 'short' })}</small>
              <span>{formatCalendarDay(date, { day: 'numeric' })}</span>
            </label>
          ))}
        </div>
        <DatePicker
          label="Pilih tanggal lain"
          value={form.date}
          min={dates[0]}
          selected={isOtherDate}
          onChange={pickDate}
        />
        {groupError('date')}
      </fieldset>

      <fieldset className="booking-group" {...invalid('time')}>
        <legend>Jam</legend>
        <div className="booking-times">
          {JAM_OPTIONS.map((time) => (
            <label key={time} className="booking-pick">
              <input
                type="radio"
                name="time"
                value={time}
                checked={form.time === time}
                disabled={isClosed(form.date, time)}
                onChange={() => updateField('time', time)}
              />
              <span>{time.replace(':', '.')}</span>
            </label>
          ))}
        </div>
        {groupError('time')}
      </fieldset>

      <fieldset className="booking-group">
        <legend>Data kamu</legend>
        <div className="booking-person">
          <Field label="Nama" htmlFor="name" error={errors.name}>
            <input
              id="name"
              name="name"
              autoComplete="name"
              maxLength={100}
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              required
              {...invalid('name')}
            />
          </Field>
          <Field label="Nomor WhatsApp" htmlFor="phone" error={errors.phone}>
            <input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(event) => updateField('phone', event.target.value)}
              required
              {...invalid('phone')}
            />
          </Field>
        </div>
        <Field
          label="Catatan (opsional)"
          htmlFor="notes"
          hint={form.notes ? `${form.notes.length}/500 karakter` : undefined}
          error={errors.notes}
        >
          <textarea
            id="notes"
            name="notes"
            rows={2}
            value={form.notes}
            onChange={(event) => updateField('notes', event.target.value)}
            maxLength={500}
            {...invalid('notes')}
          />
        </Field>
      </fieldset>

      <div className="booking-bar">
        <div aria-live="polite">
          {selectedServices.length > 0 ? (
            <>
              <strong>{formatRupiah(totalPrice)}</strong>
              <p>{summary}</p>
            </>
          ) : (
            <p>Belum ada layanan dipilih</p>
          )}
        </div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Menyimpan...' : 'Buat reservasi'}
        </Button>
        {submitError ? (
          <p className="form-field__error" role="alert">
            {submitError}
          </p>
        ) : null}
      </div>
    </form>
  );
}
