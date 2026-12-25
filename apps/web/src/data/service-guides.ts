type ServiceGuide = {
  /** What the price covers, shown next to it. */
  included?: string;
  before: string[];
  after: string[];
};

/**
 * Advice per catalog category. General care comes from the salon's knowledge base and the reviewed
 * AAD and NHS sources in apps/ai/rag. The owner confirmed on 2026-12-25: what a haircut includes, no
 * shampoo for 3 days after keratin, smoothing or coloring (not perming), smoothing on bleached hair,
 * and that the salon does bleaching (no price yet). How long results last follows Cleveland Clinic
 * (keratin) and Healthline (keratin, perm). Ask the owner before adding any other promise.
 */
const SERVICE_GUIDES: Record<string, ServiceGuide> = {
  haircut: {
    included: 'Sudah termasuk keramas dan blow.',
    before: [
      'Ceritakan bentuk potongan yang kamu mau dan bagian mana yang ingin tetap panjang.',
      'Bilang juga seberapa sering kamu menata rambut sendiri, supaya potongannya gampang diurus tiap hari.',
      'Kalau rambutmu keriting, bahas ketebalan layernya. Layer yang terlalu tipis bisa bikin bentuk ikalnya kurang jelas.',
    ],
    after: [
      'Pakai kondisioner setiap habis keramas. Rambut lurus atau halus cukup di ujungnya, rambut kering atau keriting boleh di sepanjang batangnya.',
      'Rapikan ujung rambut secara berkala, terutama kalau mulai bercabang.',
    ],
  },
  'hair treatment': {
    before: [
      'Tunjukkan bagian yang paling kering atau paling sering kusut.',
      'Kalau kulit kepala sedang perih atau luka, bilang dulu sebelum mulai dipijat.',
    ],
    after: [
      'Hindari keramas dengan air panas supaya rambut tidak cepat kering lagi.',
      'Kurangi hair dryer dan catokan. Kalau perlu, pakai panas rendah atau sedang.',
      'Rontok yang tidak biasa perlu diperiksa dokter kulit untuk tahu penyebabnya.',
    ],
  },
  smoothing: {
    before: [
      'Ceritakan riwayat rambutmu: pernah diwarnai, dibleaching, diluruskan, atau dikeriting.',
      'Rambut bekas bleaching tetap bisa dikerjakan, tapi perlu perawatan dulu.',
      'Bahas seberapa lurus hasil yang kamu mau sebelum pengerjaan dimulai.',
    ],
    after: [
      'Tunggu 3 hari sebelum keramas lagi. Soal mengikat rambut, tanya stylist dulu.',
      'Keringkan dengan handuk lembut tanpa digosok keras.',
      'Kalau memakai alat panas, pilih panas rendah atau sedang dan pakai pelindung panas.',
      'Hasil keratin bisa tahan sampai sekitar 6 bulan, tergantung kondisi rambut dan seberapa sering kamu keramas.',
    ],
  },
  'hair coloring': {
    before: [
      'Ceritakan warna rambutmu sekarang dan riwayat pewarnaan atau bleaching sebelumnya.',
      'Mau bleaching juga bisa. Tanyakan dulu harga dan lama pengerjaannya, karena belum ada di daftar harga.',
      'Kalau kulit kepalamu pernah bereaksi terhadap pewarna rambut, bilang sebelum mulai.',
      'Rambut yang rusak karena bleaching sebaiknya dipulihkan dulu sebelum dibleaching lagi.',
    ],
    after: [
      'Tunggu 3 hari sebelum keramas lagi, lalu pakai sampo khusus rambut diwarnai supaya warnanya lebih awet.',
      'Warnanya pelan-pelan pudar setiap kali keramas, dan akar yang baru tumbuh tetap berwarna asli.',
      'Periksakan ke dokter kalau kulit kepala terasa perih dan makin parah. Bengkak di mulut atau sulit bernapas perlu pertolongan darurat.',
    ],
  },
  'hair styling': {
    before: [
      'Pilih jam yang memberi jeda sebelum acaramu dimulai.',
      'Bilang jenis acaranya dan seberapa besar volume yang kamu mau.',
    ],
    after: [
      'Kalau menata ulang di rumah, pakai panas rendah atau sedang dan pelindung panas.',
      'Beri rambut jeda dari alat panas di hari-hari berikutnya.',
    ],
  },
  perming: {
    before: [
      'Bahas ukuran ikal yang kamu mau, dari gelombang longgar sampai ikal yang lebih rapat.',
      'Ceritakan kalau rambutmu pernah diwarnai, dibleaching, atau diluruskan. Proses kimia bisa merusak batang rambut.',
    ],
    after: [
      'Tanyakan ke stylist kapan kamu boleh keramas lagi.',
      'Uraikan kusut saat rambut basah dengan jari dan kondisioner tanpa bilas. Hindari menyisir saat kering.',
      'Oleskan kondisioner tanpa bilas ke batang rambut yang masih agak lembap, jangan ke kulit kepala.',
      'Ikalnya umumnya tahan 3 sampai 6 bulan, tergantung jenis rambut dan perawatannya.',
    ],
  },
};

/** Undefined for a category without written advice, so a new category never gets the wrong one. */
export function getServiceGuide(category: string): ServiceGuide | undefined {
  return SERVICE_GUIDES[category.trim().toLowerCase()];
}
