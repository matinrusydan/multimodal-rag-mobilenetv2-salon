export interface SocialLink {
  platform: string;
  url: string;
  icon: string;
  isActive: boolean;
}

export interface SalonInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  mapUrl?: string;
  mapEmbedUrl: string;
  operatingHours: {
    days: string;
    hours: string;
  }[];
  socialLinks: SocialLink[];
  stats: {
    label: string;
    value: string;
  }[];
}

export const salonInfo: SalonInfo = {
  name: 'TIEN SALON',
  tagline: 'Perawatan rambut dengan harga yang jelas dan jadwal yang bisa kamu pilih sendiri.',
  address:
    'Jl. Raya Rajapolah, Pukes, Rajapolah, Kec. Rajapolah, Kab. Tasikmalaya, Jawa Barat 46155',
  phone: '+62 813-2166-1545',
  email: 'hello@tiensalon.my.id',
  mapUrl: 'https://maps.app.goo.gl/ZwnCSDhwy8rb2Z92A',
  mapEmbedUrl: 'https://www.google.com/maps?q=-7.2257772,108.1898656&z=17&output=embed',
  operatingHours: [{ days: 'Setiap hari', hours: '06.00-22.00' }],
  socialLinks: [
    { platform: 'Instagram', url: 'https://instagram.com', icon: 'Instagram', isActive: false },
    { platform: 'Facebook', url: 'https://facebook.com', icon: 'Facebook', isActive: false },
    { platform: 'TikTok', url: 'https://tiktok.com', icon: 'TikTok', isActive: false },
    {
      platform: 'WhatsApp',
      url: 'https://wa.me/6281321661545',
      icon: 'WhatsApp',
      isActive: true,
    },
  ],
  stats: [{ label: 'Tahun Pengalaman', value: '10+' }],
};

const LEGACY_PLACEHOLDER_TAGLINE = 'Hair care reservation experience for modern salon rituals.';
const LEGACY_PLACEHOLDER_PHONE = '+62 812-3456-7890';
const LEGACY_PLACEHOLDER_EMAIL = 'hello@tiensalon.com';
const LEGACY_PLACEHOLDER_ADDRESSES = new Set([
  'kp. pukes jl. raya rajapolah, kab. tasikmalaya, jawa barat 46153',
  'jl. raya cibodas, cirangkong, rajapolah, kab. tasikmalaya, jawa barat 46153',
]);

function normalizeScheduleText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, '')
    .trim();
}

function isLegacyOperatingHours(items?: SalonInfo['operatingHours']): boolean {
  if (!Array.isArray(items) || items.length !== 2) {
    return false;
  }
  return (
    normalizeScheduleText(items[0].days) === 'senin-jumat' &&
    normalizeScheduleText(items[0].hours) === '08.00-20.00' &&
    normalizeScheduleText(items[1].days) === 'sabtu-minggu' &&
    normalizeScheduleText(items[1].hours) === '09.00-18.00'
  );
}

/** The seeded figures were placeholders, and the admin form has no field to correct them. */
function isLegacyStats(items: SalonInfo['stats']): boolean {
  return items.map((item) => item.value).join('|') === '500+|5|20+';
}

/** Placeholder figures the owner asked to drop. Saved settings can still hold them. */
const HIDDEN_STATS = new Set(['pelanggan puas', 'layanan']);

function toPublicStats(items?: SalonInfo['stats']): SalonInfo['stats'] {
  if (!items || isLegacyStats(items)) return salonInfo.stats;
  const shown = items.filter((item) => !HIDDEN_STATS.has(item.label.trim().toLowerCase()));
  return shown.length > 0 ? shown : salonInfo.stats;
}

/** Groups an Indonesian mobile number as +62 8xx-xxxx-xxxx. Any other number stays as typed. */
function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0/, '62');
  const match = /^62(8\d{2})(\d{4})(\d{3,5})$/.exec(digits);
  return match ? `+62 ${match[1]}-${match[2]}-${match[3]}` : value;
}

export function mergeSalonInfo(site?: Partial<SalonInfo> | null): SalonInfo {
  if (!site) {
    return {
      ...salonInfo,
      operatingHours: salonInfo.operatingHours.map((item) => ({ ...item })),
      socialLinks: salonInfo.socialLinks.map((item) => ({ ...item })),
      stats: salonInfo.stats.map((item) => ({ ...item })),
    };
  }

  const rawAddress = typeof site.address === 'string' ? site.address.trim() : '';
  const rawPhone = typeof site.phone === 'string' ? site.phone.trim() : '';
  const rawEmail = typeof site.email === 'string' ? site.email.trim() : '';
  const address =
    !rawAddress || LEGACY_PLACEHOLDER_ADDRESSES.has(rawAddress.toLowerCase())
      ? salonInfo.address
      : rawAddress;
  const phone =
    !rawPhone || rawPhone === LEGACY_PLACEHOLDER_PHONE ? salonInfo.phone : formatPhone(rawPhone);
  const email =
    !rawEmail || rawEmail.toLowerCase() === LEGACY_PLACEHOLDER_EMAIL ? salonInfo.email : rawEmail;
  const operatingHours =
    site.operatingHours &&
    site.operatingHours.length > 0 &&
    !isLegacyOperatingHours(site.operatingHours)
      ? site.operatingHours
      : salonInfo.operatingHours;

  return {
    name: site.name || salonInfo.name,
    tagline:
      !site.tagline || site.tagline.trim() === LEGACY_PLACEHOLDER_TAGLINE
        ? salonInfo.tagline
        : site.tagline,
    address,
    phone,
    email,
    mapUrl: site.mapUrl || salonInfo.mapUrl,
    mapEmbedUrl: site.mapEmbedUrl || salonInfo.mapEmbedUrl,
    operatingHours,
    socialLinks: normalizeSocialLinks(site.socialLinks),
    stats: toPublicStats(site.stats),
  };
}

export function normalizeSocialLinks(
  links?: ReadonlyArray<Partial<SocialLink>> | null,
): SocialLink[] {
  if (!Array.isArray(links)) {
    return salonInfo.socialLinks.map((item) => ({ ...item }));
  }
  return links
    .map((item) => ({
      platform: String(item.platform ?? '').trim(),
      url: String(item.url ?? '').trim(),
      icon: String(item.icon ?? item.platform ?? 'Website').trim() || 'Website',
      isActive: item.isActive !== false,
    }))
    .filter((item) => item.platform.length > 0 || item.url.length > 0);
}

export function getActiveSocialLinks(links: ReadonlyArray<Partial<SocialLink>>): SocialLink[] {
  return normalizeSocialLinks(links).filter((item) => item.isActive && item.url.length > 0);
}
