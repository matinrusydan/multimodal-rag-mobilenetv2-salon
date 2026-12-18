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
  tagline: 'Hair care reservation experience for modern salon rituals.',
  address: 'Kp. Pukes Jl. Raya Rajapolah, Kab. Tasikmalaya, Jawa Barat 46153',
  phone: '+62 813-2166-1545',
  email: 'hello@tiensalon.my.id',
  mapUrl: 'https://maps.app.goo.gl/ZwnCSDhwy8rb2Z92A',
  mapEmbedUrl: 'https://www.google.com/maps?q=-7.2257772,108.1898656&z=17&output=embed',
  operatingHours: [
    { days: 'Senin-Jumat', hours: '08.00-20.00' },
    { days: 'Sabtu-Minggu', hours: '09.00-18.00' },
  ],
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
  stats: [
    { label: 'Pelanggan Puas', value: '500+' },
    { label: 'Tahun Pengalaman', value: '5' },
    { label: 'Layanan', value: '20+' },
  ],
};

const LEGACY_PLACEHOLDER_PHONE = '+62 812-3456-7890';
const LEGACY_PLACEHOLDER_EMAIL = 'hello@tiensalon.com';

export function mergeSalonInfo(site?: Partial<SalonInfo> | null): SalonInfo {
  if (!site) {
    return {
      ...salonInfo,
      operatingHours: salonInfo.operatingHours.map((item) => ({ ...item })),
      socialLinks: salonInfo.socialLinks.map((item) => ({ ...item })),
      stats: salonInfo.stats.map((item) => ({ ...item })),
    };
  }

  const rawPhone = typeof site.phone === 'string' ? site.phone.trim() : '';
  const rawEmail = typeof site.email === 'string' ? site.email.trim() : '';
  const phone = !rawPhone || rawPhone === LEGACY_PLACEHOLDER_PHONE ? salonInfo.phone : rawPhone;
  const email =
    !rawEmail || rawEmail.toLowerCase() === LEGACY_PLACEHOLDER_EMAIL ? salonInfo.email : rawEmail;

  return {
    name: site.name || salonInfo.name,
    tagline: site.tagline || salonInfo.tagline,
    address: site.address || salonInfo.address,
    phone,
    email,
    mapUrl: site.mapUrl || salonInfo.mapUrl,
    mapEmbedUrl: site.mapEmbedUrl || salonInfo.mapEmbedUrl,
    operatingHours:
      site.operatingHours && site.operatingHours.length > 0
        ? site.operatingHours
        : salonInfo.operatingHours,
    socialLinks: normalizeSocialLinks(site.socialLinks),
    stats: site.stats && site.stats.length > 0 ? site.stats : salonInfo.stats,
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
