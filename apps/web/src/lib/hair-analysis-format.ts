import type { AnalyzeResponse } from '@rag-salon/shared-types';

export type AnalysisMetricItem = {
  label: string;
  value: string;
  note?: string;
};

const TYPE_LABELS: Record<string, string> = {
  lurus: 'Lurus',
  bergelombang: 'Bergelombang',
  keriting: 'Keriting',
  'sangat-keriting': 'Sangat keriting',
};

const LENGTH_SHORT_LABELS: Record<string, string> = {
  pendek: 'Pendek',
  'pendek-menengah': 'Pendek-Sebahu',
  menengah: 'Sedang',
  panjang: 'Panjang',
};

const VOLUME_LABELS: Record<string, string> = {
  tipis: 'Tipis',
  sedang: 'Sedang',
  tebal: 'Tebal',
};

const COLOR_LABELS: Record<string, string> = {
  hitam: 'Hitam',
  gelap: 'Gelap',
  'abu-gelap': 'Abu gelap',
  cokelat: 'Cokelat',
  abu: 'Abu-abu',
  'cokelat-terang': 'Cokelat terang',
  pirang: 'Pirang',
  terang: 'Terang',
};

const TEXTURE_LABELS: Record<string, string> = {
  halus: 'Halus',
  sedang: 'Sedang',
  kasar: 'Kasar',
};

const TIED_STYLE_LABELS: Record<string, string> = {
  ponytail: 'Kuncir ekor kuda',
  bun: 'Cepol',
  braid: 'Kepang',
  'half-up': 'Setengah terikat',
  loose: 'Terurai',
};

function formatIdDecimal(value: number, digits = 2): string {
  return value.toFixed(digits).replace('.', ',');
}

export function formatHairTypeLabel(label?: string | null): string {
  if (!label) return 'Tidak diketahui';
  return TYPE_LABELS[label] ?? label;
}

export function formatHairLengthShort(label?: string | null): string {
  if (!label) return 'Tidak diketahui';
  return LENGTH_SHORT_LABELS[label] ?? label;
}

export function formatHairVolumeLabel(label?: string | null): string {
  if (!label) return '-';
  return VOLUME_LABELS[label] ?? label;
}

export function formatHairColorLabel(color?: string | null): string {
  if (!color) return '';
  return COLOR_LABELS[color] ?? color;
}

export function formatHairTextureLabel(texture?: string | null): string {
  if (!texture) return '';
  return TEXTURE_LABELS[texture] ?? texture;
}

export function formatTiedStyleLabel(style?: string | null): string {
  if (!style) return 'Terikat';
  return TIED_STYLE_LABELS[style] ?? style;
}

const COLOR_PROSE_LABELS: Record<string, string> = {
  hitam: 'hitam',
  gelap: 'bernuansa gelap',
  'abu-gelap': 'bernuansa abu gelap',
  cokelat: 'cokelat',
  abu: 'abu-abu',
  'cokelat-terang': 'cokelat terang',
  pirang: 'pirang',
  terang: 'bernuansa terang',
};

function buildLengthAndVolumeClause(lengthLabel: string, volumeLabel: string | null): string {
  switch (lengthLabel) {
    case 'pendek':
      return volumeLabel
        ? `dan pendek di atas dagu, dengan volume yang ${volumeLabel}`
        : 'dan pendek di atas dagu';
    case 'pendek-menengah':
      return volumeLabel
        ? `dengan panjang sekitar dagu hingga sebahu, bervolume ${volumeLabel}`
        : 'dengan panjang sekitar dagu hingga sebahu';
    case 'menengah':
      return volumeLabel
        ? `dengan panjang sedang sekitar sebahu hingga punggung atas, bervolume ${volumeLabel}`
        : 'dengan panjang sedang sekitar sebahu hingga punggung atas';
    case 'panjang':
      return volumeLabel
        ? `dan panjang melewati punggung tengah, dengan volume yang ${volumeLabel}`
        : 'dan panjang melewati punggung tengah';
    default:
      return volumeLabel
        ? `dengan panjang kategori ${lengthLabel}, bervolume ${volumeLabel}`
        : `dengan panjang kategori ${lengthLabel}`;
  }
}

export function buildRiskNotes(result: AnalyzeResponse): string[] {
  const notes: string[] = [];
  if (result.tiedHair?.tied) {
    const style = formatTiedStyleLabel(result.tiedHair.style).toLowerCase();
    notes.push(
      `Rambut terlihat sedang terikat (${style}). Unggah foto saat rambut terurai jika ingin pembacaan panjang yang lebih pas.`,
    );
  }
  const risk = result.hairFeatures?.riskSigns;
  if (risk?.bleach || risk?.dry) {
    const flags: string[] = [];
    if (risk.bleach) flags.push('riwayat pewarnaan atau bleaching');
    if (risk.dry) flags.push('rambut cenderung kering');
    notes.push(
      `Ada indikasi ${flags.join(' dan ')}, jadi sebaiknya konsultasikan dulu dengan stylist sebelum memilih treatment kimia.`,
    );
  }
  return notes;
}

export function formatHairAnalysisSummary(
  result: AnalyzeResponse,
  options: { includeNotes?: boolean } = {},
): string {
  const { includeNotes = true } = options;
  const typeText = formatHairTypeLabel(result.hairType.label).toLowerCase();
  const volumeLabel = result.hairVolume?.label
    ? formatHairVolumeLabel(result.hairVolume.label).toLowerCase()
    : null;
  const lengthVolumeClause = buildLengthAndVolumeClause(result.hairLength.label, volumeLabel);

  const sentences: string[] = [`Rambutmu terlihat ${typeText} ${lengthVolumeClause}.`];

  const rawColor = result.hairFeatures?.color;
  const colorText = rawColor
    ? (COLOR_PROSE_LABELS[rawColor] ?? formatHairColorLabel(rawColor).toLowerCase())
    : '';
  const textureText = formatHairTextureLabel(result.hairFeatures?.texture).toLowerCase();
  if (colorText && textureText) {
    sentences.push(`Warnanya tampak ${colorText} dengan tekstur helai ${textureText}.`);
  } else if (colorText) {
    sentences.push(`Warnanya tampak ${colorText}.`);
  } else if (textureText) {
    sentences.push(`Tekstur helai rambutnya tampak ${textureText}.`);
  }

  sentences.push(
    'Profil ini sudah tersimpan, jadi kamu bisa langsung tanyakan rekomendasi perawatan atau layanan salon yang paling pas.',
  );

  if (includeNotes) {
    if (result.tiedHair?.tied) {
      const style = formatTiedStyleLabel(result.tiedHair.style).toLowerCase();
      sentences.push(
        `Karena rambut terlihat sedang terikat (${style}), kamu bisa unggah foto saat rambut terurai jika ingin pembacaan panjang yang lebih pas.`,
      );
    }

    const risk = result.hairFeatures?.riskSigns;
    if (risk?.bleach || risk?.dry) {
      const flags: string[] = [];
      if (risk.bleach) flags.push('riwayat pewarnaan atau bleaching');
      if (risk.dry) flags.push('rambut cenderung kering');
      sentences.push(
        `Ada indikasi ${flags.join(' dan ')}, jadi sebaiknya konsultasikan dulu dengan stylist sebelum memilih treatment kimia.`,
      );
    }
  }

  return sentences.join(' ');
}

export function buildAnalysisMetrics(result: AnalyzeResponse): AnalysisMetricItem[] {
  const items: AnalysisMetricItem[] = [
    {
      label: 'Jenis',
      value: formatHairTypeLabel(result.hairType.label),
      note:
        typeof result.hairType.confidence === 'number'
          ? `${Math.round(result.hairType.confidence * 100)}%`
          : undefined,
    },
    {
      label: 'Panjang',
      value: formatHairLengthShort(result.hairLength.label),
      note:
        typeof result.geometry?.head_units === 'number' &&
        Number.isFinite(result.geometry.head_units)
          ? `${formatIdDecimal(result.geometry.head_units)} HU`
          : undefined,
    },
  ];

  if (result.hairVolume?.label) {
    items.push({
      label: 'Volume',
      value: formatHairVolumeLabel(result.hairVolume.label),
    });
  } else if (result.tiedHair?.tied) {
    items.push({
      label: 'Tatanan',
      value: formatTiedStyleLabel(result.tiedHair.style),
    });
  }

  const colorText = formatHairColorLabel(result.hairFeatures?.color);
  const textureText = formatHairTextureLabel(result.hairFeatures?.texture);
  if (colorText || textureText) {
    items.push({
      label: 'Visual',
      value: [colorText, textureText].filter(Boolean).join(' · '),
    });
  }

  return items;
}
