// End-to-end check through the website: browser route handlers -> API -> database.
// Needs an account with the Testing role and "Mode testing" switched on in Admin > Pengaturan,
// or admin credentials so the script can switch it on itself.
// Test data is removed and the testing endpoints are closed at the end, also after a failure.
//
// E2E_EMAIL, E2E_PASSWORD            Testing account (required)
// E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD  optional, also checks that an admin is refused
// E2E_BASE_URL                       default http://127.0.0.1:3000
import { randomInt } from 'node:crypto';

const BASE = (process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
const { E2E_EMAIL, E2E_PASSWORD, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } = process.env;
const GUEST_NAME = 'Tes E2E TIEN SALON';
const PHONE = '081200000000';

if (process.argv.includes('--help') || !E2E_EMAIL || !E2E_PASSWORD) {
  console.log('Isi E2E_EMAIL dan E2E_PASSWORD. Opsional: E2E_BASE_URL, E2E_ADMIN_EMAIL/PASSWORD.');
  process.exit(process.argv.includes('--help') ? 0 : 2);
}

let failed = 0;
function check(name, passed, detail = '') {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok   ' : 'GAGAL'} ${name}${passed || !detail ? '' : ` (${detail})`}`);
  return passed;
}

/** A visitor with their own cookies. */
function visitor() {
  let cookie = '';
  return async (path, body, method = body === undefined ? 'GET' : 'POST') => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
      headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const item of res.headers.getSetCookie()) cookie = item.split(';')[0];
    const json = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
    return { status: res.status, location: res.headers.get('location') ?? '', data: json?.data };
  };
}

const guest = visitor();
const tester = visitor();
const admin = visitor();
let opened = false;

async function run() {
  for (const path of [
    '/',
    '/services',
    '/consult',
    '/reservation',
    '/reservation/check',
    '/auth',
  ]) {
    const { status } = await guest(path);
    check(`halaman ${path}`, status === 200, status);
  }
  for (const path of ['/reservation/history', '/account', '/admin']) {
    const { location } = await guest(path);
    check(`${path} meminta login`, location.includes('/auth'), location);
  }

  const login = await tester('/api/auth/login', { email: E2E_EMAIL, password: E2E_PASSWORD });
  const isTester = login.data?.user?.roles?.includes('TESTING');
  if (!check('akun tes masuk dengan role Testing', isTester, login.status)) return;

  if (E2E_ADMIN_EMAIL && E2E_ADMIN_PASSWORD) {
    await admin('/api/auth/login', { email: E2E_ADMIN_EMAIL, password: E2E_ADMIN_PASSWORD });
    await admin('/api/admin/settings/testing-mode', { enabled: true }, 'PUT');
    const refused = await admin('/api/admin/testing/status');
    check('admin ditolak di endpoint testing', refused.status === 403, refused.status);
  }
  const anonymous = await guest('/api/admin/testing/status');
  check('tanpa login ditolak di endpoint testing', anonymous.status === 401, anonymous.status);
  const status = await tester('/api/admin/testing/status');
  opened = check(
    'endpoint testing terbuka untuk role Testing',
    status.status === 200,
    status.status,
  );
  if (!opened) {
    console.log('      Nyalakan "Mode testing" di Admin > Pengaturan, lalu ulangi.');
    return;
  }

  const services = await guest('/api/services');
  const serviceIds = [services.data?.[0]?.id];
  // A distant day keeps the test away from real bookings.
  const date = new Date(Date.now() + randomInt(200, 300) * 86_400_000).toISOString().slice(0, 10);
  const booking = { serviceIds, date, time: '10:00', phone: PHONE };

  const refusedGuest = await guest('/api/reservations', booking);
  check('tamu tanpa nama ditolak', refusedGuest.status === 400, refusedGuest.status);
  const created = await guest('/api/reservations', { ...booking, name: GUEST_NAME });
  if (!check('tamu membuat reservasi', created.status === 201, created.status)) return;
  const { accessCode, id } = created.data;
  const wrong = await guest('/api/reservations/track', { accessCode: 'TS-AAAA-AAAA' });
  check('kode salah ditolak', wrong.status === 404, wrong.status);
  const qris = await guest('/api/payments/qris', { accessCode });
  check('QRIS tamu dibuat', qris.data?.payableAmount > 0 && qris.data?.qrDataUrl, qris.status);
  const approved = await tester(`/api/admin/testing/reservations/${id}/approve`, {});
  check('pembayaran uji disetujui', approved.data?.status === 'paid', approved.status);
  const tracked = (await guest('/api/reservations/track', { accessCode: accessCode.toLowerCase() }))
    .data?.reservation;
  check(
    'kode menampilkan lunas dan dikonfirmasi',
    tracked?.payment?.status === 'paid' && tracked?.status === 'confirmed',
  );

  const own = await tester('/api/reservations', booking);
  check('akun membuat reservasi', own.status === 201, own.status);
  const history = (await tester('/api/reservations')).data ?? [];
  check(
    'riwayat hanya berisi milik akun',
    history.some((r) => r.id === own.data?.id) && !history.some((r) => r.id === id),
  );
  const foreign = await tester(`/api/payments/status/${id}`);
  check('pembayaran orang lain ditolak', foreign.status === 403, foreign.status);
}

try {
  await run();
} catch (error) {
  check('pengujian berjalan sampai selesai', false, error.message);
} finally {
  if (opened) {
    const done = await tester('/api/admin/testing/finish', {}).catch(() => ({ status: 0 }));
    check(`data uji dihapus (${done.data?.deleted ?? 0})`, done.status === 200, done.status);
    const closed = await tester('/api/admin/testing/status').catch(() => ({ status: 0 }));
    check('endpoint testing tertutup lagi', closed.status === 404, closed.status);
  }
}
console.log(failed ? `\n${failed} pemeriksaan gagal di ${BASE}` : `\nSemua lolos di ${BASE}`);
process.exitCode = failed ? 1 : 0;
