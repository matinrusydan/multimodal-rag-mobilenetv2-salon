export interface ServiceIconOption {
  id: string;
  label: string;
  path: string;
  group: 'Utama' | 'Alat & Styling' | 'Perawatan & Spa' | 'Premium & Kecantikan';
}

export const DEFAULT_SERVICE_ICON_PATH = '/images/services/creambath.png';

/** Pustaka 24 ikon layanan TIEN SALON (6 aset utama + 18 ikon SVG senada). */
export const SERVICE_ICONS: ServiceIconOption[] = [
  {
    id: 'creambath',
    label: 'Hair Spa / Creambath',
    path: '/images/services/creambath.png',
    group: 'Utama',
  },
  {
    id: 'haircut',
    label: 'Haircut & Cart',
    path: '/images/services/haircut.png',
    group: 'Utama',
  },
  {
    id: 'smoothing',
    label: 'Smoothing / Keratin',
    path: '/images/services/smoothing.png',
    group: 'Utama',
  },
  {
    id: 'coloring',
    label: 'Hair Coloring',
    path: '/images/services/coloring.png',
    group: 'Utama',
  },
  {
    id: 'treatment',
    label: 'Scalp Treatment',
    path: '/images/services/treatment.png',
    group: 'Utama',
  },
  {
    id: 'hairstyle',
    label: 'Blowout Hairstyle',
    path: '/images/services/hairstyle.png',
    group: 'Utama',
  },
  {
    id: 'hair-dryer',
    label: 'Hair Dryer',
    path: '/images/services/icons/hair-dryer.svg',
    group: 'Alat & Styling',
  },
  {
    id: 'comb',
    label: 'Sisir Salon',
    path: '/images/services/icons/comb.svg',
    group: 'Alat & Styling',
  },
  {
    id: 'hair-brush',
    label: 'Sisir Bulat',
    path: '/images/services/icons/hair-brush.svg',
    group: 'Alat & Styling',
  },
  {
    id: 'straightener',
    label: 'Catokan Lurus',
    path: '/images/services/icons/straightener.svg',
    group: 'Alat & Styling',
  },
  {
    id: 'curling-iron',
    label: 'Curling Iron',
    path: '/images/services/icons/curling-iron.svg',
    group: 'Alat & Styling',
  },
  {
    id: 'hair-waves',
    label: 'Wave Styling',
    path: '/images/services/icons/hair-waves.svg',
    group: 'Alat & Styling',
  },
  {
    id: 'hair-mask',
    label: 'Hair Mask Jar',
    path: '/images/services/icons/hair-mask.svg',
    group: 'Perawatan & Spa',
  },
  {
    id: 'shampoo',
    label: 'Hair Shampoo',
    path: '/images/services/icons/shampoo.svg',
    group: 'Perawatan & Spa',
  },
  {
    id: 'serum-drop',
    label: 'Hair Serum',
    path: '/images/services/icons/serum-drop.svg',
    group: 'Perawatan & Spa',
  },
  {
    id: 'hair-oil',
    label: 'Vitamin Oil',
    path: '/images/services/icons/hair-oil.svg',
    group: 'Perawatan & Spa',
  },
  {
    id: 'scalp-massage',
    label: 'Pijat Kepala',
    path: '/images/services/icons/scalp-massage.svg',
    group: 'Perawatan & Spa',
  },
  {
    id: 'lotus-spa',
    label: 'Relax Lotus',
    path: '/images/services/icons/lotus-spa.svg',
    group: 'Perawatan & Spa',
  },
  {
    id: 'salon-mirror',
    label: 'Salon Mirror',
    path: '/images/services/icons/salon-mirror.svg',
    group: 'Premium & Kecantikan',
  },
  {
    id: 'crown-vip',
    label: 'Paket VIP',
    path: '/images/services/icons/crown-vip.svg',
    group: 'Premium & Kecantikan',
  },
  {
    id: 'hair-ribbon',
    label: 'Hair Updo / Ribbon',
    path: '/images/services/icons/hair-ribbon.svg',
    group: 'Premium & Kecantikan',
  },
  {
    id: 'sparkle-gloss',
    label: 'Glossy Shine',
    path: '/images/services/icons/sparkle-gloss.svg',
    group: 'Premium & Kecantikan',
  },
  {
    id: 'facial-spa',
    label: 'Face & Mask Spa',
    path: '/images/services/icons/facial-spa.svg',
    group: 'Premium & Kecantikan',
  },
  {
    id: 'nail-care',
    label: 'Nail Care',
    path: '/images/services/icons/nail-care.svg',
    group: 'Premium & Kecantikan',
  },
];

export function resolveServiceIcon(path?: string | null): string {
  const clean = path?.trim();
  if (!clean) {
    return DEFAULT_SERVICE_ICON_PATH;
  }
  return clean;
}

export function findServiceIconOption(path?: string | null): ServiceIconOption | undefined {
  const clean = path?.trim();
  if (!clean) {
    return SERVICE_ICONS[0];
  }
  return SERVICE_ICONS.find((item) => item.path === clean || item.id === clean);
}
