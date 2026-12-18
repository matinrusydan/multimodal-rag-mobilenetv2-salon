import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TIEN SALON — Perawatan Rambut & Konsultasi AI',
    short_name: 'TIEN SALON',
    description:
      'Layanan perawatan rambut profesional, analisis profil rambut AI, dan reservasi online TIEN SALON.',
    start_url: '/home',
    display: 'standalone',
    background_color: '#FDF6F0',
    theme_color: '#52002F',
    lang: 'id',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
