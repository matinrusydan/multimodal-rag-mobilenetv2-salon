const RUPIAH_FORMATTER = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatRupiah(value: number): string {
  return RUPIAH_FORMATTER.format(value);
}

export function formatDate(value: string): string {
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return DATE_FORMATTER.format(parsed);
}

/** Next bookable days as YYYY-MM-DD, counted from tomorrow in salon time (WIB). */
export function getUpcomingDates(count: number, now = new Date()): string[] {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(`${today}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + index + 1);
    return day.toISOString().slice(0, 10);
  });
}

export function getTomorrowInputValue(now?: Date): string {
  return getUpcomingDates(1, now)[0];
}

/** Formats a YYYY-MM-DD value without shifting it to another day. */
export function formatCalendarDay(value: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('id-ID', { ...options, timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} jam` : '', rest ? `${rest} menit` : ''].filter(Boolean).join(' ');
}
