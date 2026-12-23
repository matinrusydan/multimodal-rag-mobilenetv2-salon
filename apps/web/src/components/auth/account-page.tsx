'use client';

import type { Reservation } from '@rag-salon/shared-types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { AccountPassword } from '@/components/auth/account-password';
import { AccountProfile, type Profile } from '@/components/auth/account-profile';
import { groupReservations } from '@/components/reservation/reservation-history';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { formatCalendarDay, formatDate, formatRupiah } from '@/lib/format';
import {
  BOOKING_LABEL,
  isUpcoming,
  payableTotal,
  paymentLabel,
  serviceNames,
} from '@/lib/reservation-view';
import { useAuth } from '@/lib/use-auth';

async function fetchData<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  const body = (await res.json().catch(() => null)) as { data?: T } | null;
  if (!res.ok || !body?.data) throw new Error(url);
  return body.data;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 ? words[words.length - 1] : '']
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}

export function AccountPage() {
  const router = useRouter();
  const { logout } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileFailed, setProfileFailed] = useState(false);
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [reservationsFailed, setReservationsFailed] = useState(false);

  const loadProfile = useCallback(() => {
    setProfileFailed(false);
    fetchData<Profile>('/api/auth/profile')
      .then(setProfile)
      .catch(() => setProfileFailed(true));
  }, []);
  const loadReservations = useCallback(() => {
    setReservationsFailed(false);
    fetchData<Reservation[]>('/api/reservations')
      .then(setReservations)
      .catch(() => setReservationsFailed(true));
  }, []);

  useEffect(() => {
    loadProfile();
    loadReservations();
  }, [loadProfile, loadReservations]);

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  if (profileFailed) {
    return (
      <div className="resv-blank" role="alert">
        <h1>Data akun belum bisa dimuat</h1>
        <p>Periksa koneksi internetmu, lalu coba lagi.</p>
        <Button type="button" onClick={loadProfile}>
          Coba lagi
        </Button>
      </div>
    );
  }
  if (!profile) return <LoadingSpinner label="Memuat akunmu..." />;

  const ordered = groupReservations(reservations ?? []).flatMap((group) => group.items);
  const next = ordered.find((item) => isUpcoming(item));
  const others = ordered.filter((item) => item !== next).slice(0, 3);

  return (
    <div className="account">
      <header className="account-head">
        <span className="account-head__mark" aria-hidden="true">
          {initials(profile.name)}
        </span>
        <div>
          <h1>{profile.name}</h1>
          <p>Terdaftar sejak {formatDate(profile.createdAt)}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void handleLogout()}>
          Keluar
        </Button>
      </header>

      <div className="account-main">
        <AccountProfile profile={profile} onSaved={setProfile} />
        <AccountPassword />

        {reservations?.length === 0 ? null : (
          <section className="account-sheet" aria-labelledby="account-recent">
            <div className="account-sheet__top">
              <h2 id="account-recent">Reservasi lainnya</h2>
              {ordered.length > 0 ? <Link href="/reservation/history">Lihat semua</Link> : null}
            </div>
            {reservationsFailed ? (
              <p role="alert">
                Reservasi belum bisa dimuat.{' '}
                <button type="button" className="account-link" onClick={loadReservations}>
                  Coba lagi
                </button>
              </p>
            ) : !reservations ? (
              <p className="account-muted">Memuat reservasi...</p>
            ) : others.length === 0 ? (
              <p className="account-muted">Belum ada reservasi lain.</p>
            ) : (
              <ul className="account-visits">
                {others.map((item) => {
                  const { label, tone } =
                    item.status === 'cancelled'
                      ? { label: BOOKING_LABEL.cancelled, tone: 'bad' }
                      : paymentLabel(item);
                  return (
                    <li key={item.id}>
                      <span>
                        <strong>{serviceNames(item)}</strong>
                        <span className="account-muted">
                          {formatDate(item.date)}, {item.time.replace(':', '.')}
                        </span>
                      </span>
                      <span>
                        <strong>{formatRupiah(payableTotal(item))}</strong>
                        <span className={`resv-status resv-status--${tone}`}>{label}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>

      <aside className="account-next" aria-labelledby="account-next">
        <h2 id="account-next">Kunjungan berikutnya</h2>
        {next ? (
          <>
            <p className="account-next__date">
              {formatCalendarDay(next.date, { weekday: 'long', day: 'numeric', month: 'long' })}
              <span>Pukul {next.time.replace(':', '.')} WIB</span>
            </p>
            <p>{serviceNames(next)}</p>
            <p>
              {formatRupiah(payableTotal(next))}, {paymentLabel(next).label.toLowerCase()}
            </p>
            <Button href="/reservation/history" variant="secondary">
              Lihat detail
            </Button>
          </>
        ) : (
          <>
            <p>
              {reservationsFailed
                ? 'Jadwalmu belum bisa dimuat.'
                : reservations
                  ? 'Belum ada jadwal. Pilih layanan dan jam yang cocok untukmu.'
                  : 'Memuat jadwalmu...'}
            </p>
            <Button href="/reservation" variant="secondary">
              Buat reservasi
            </Button>
          </>
        )}
      </aside>
    </div>
  );
}
