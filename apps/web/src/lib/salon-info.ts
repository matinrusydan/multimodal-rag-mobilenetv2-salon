import { type SalonInfo, mergeSalonInfo } from '@/data/salon-info';

/**
 * Ambil info salon dari settings publik (DB) via API, dengan fallback ke
 * data statis `salon-info.ts` bila tidak tersedia / gagal.
 *
 * Setting DB menyimpan `site` (name, tagline, address, phone, email,
 * mapEmbedUrl, operatingHours, socialLinks, stats). Field yang kosong atau
 * masih memakai placeholder warisan akan diisi dari fallback resmi.
 */
export async function getSalonInfo(): Promise<SalonInfo> {
  const baseUrl = (process.env.BACKEND_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/api/settings/public`, {
      cache: 'no-store',
    });
    if (!res.ok) return mergeSalonInfo();
    const body = (await res.json().catch(() => null)) as {
      data?: { site?: Partial<SalonInfo> | null };
    } | null;
    return mergeSalonInfo(body?.data?.site);
  } catch {
    return mergeSalonInfo();
  }
}
