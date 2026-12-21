import { timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';

export interface EmvTag {
  id: string;
  value: string;
}

export interface DynamicQrisResult {
  dynamicPayload: string;
  crc: string;
  nmid: string;
  merchantName: string;
  amount: number;
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Hitung checksum CRC-16/CCITT-FALSE sesuai spesifikasi EMVCo QRIS (poly 0x1021, init 0xFFFF).
 */
export function calculateCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseEmvTlv(payload: string): EmvTag[] {
  const clean = payload.trim();
  const tags: EmvTag[] = [];
  let idx = 0;

  while (idx + 4 <= clean.length) {
    const id = clean.slice(idx, idx + 2);
    const lenStr = clean.slice(idx + 2, idx + 4);
    const len = Number.parseInt(lenStr, 10);
    if (
      !/^\d{4}$/.test(id + lenStr) ||
      !Number.isFinite(len) ||
      len < 0 ||
      idx + 4 + len > clean.length
    ) {
      throw new Error(`Format EMVCo TLV tidak valid pada posisi ${idx} (tag ${id})`);
    }
    const value = clean.slice(idx + 4, idx + 4 + len);
    tags.push({ id, value });
    idx += 4 + len;
  }

  if (idx !== clean.length) {
    throw new Error('Panjang payload QRIS EMVCo tidak lengkap');
  }
  return tags;
}

export function serializeEmvTlv(tags: EmvTag[]): string {
  return tags
    .map((t) => {
      const len = String(t.value.length).padStart(2, '0');
      return `${t.id}${len}${t.value}`;
    })
    .join('');
}

function buildFallbackStaticQris(nmid = 'ID1026562587471', merchantName = 'TIEN SALON'): string {
  const merchantInfo = `0014ID.CO.QRIS.WWW01189360091431026562580215${nmid}0303UMI`;
  const tags: EmvTag[] = [
    { id: '00', value: '01' },
    { id: '01', value: '11' },
    { id: '26', value: merchantInfo },
    { id: '52', value: '7230' },
    { id: '53', value: '360' },
    { id: '58', value: 'ID' },
    { id: '59', value: merchantName.slice(0, 25) || 'TIEN SALON' },
    { id: '60', value: 'TASIKMALAYA' },
    { id: '61', value: '46115' },
    { id: '62', value: '0708TIEN0001' },
  ];
  const body = `${serializeEmvTlv(tags)}6304`;
  return body + calculateCrc16Ccitt(body);
}

export const DEFAULT_DEMO_STATIC_QRIS: string = buildFallbackStaticQris();

export function extractMerchantInfo(
  tags: EmvTag[],
  fallbackNmid = 'ID1026562587471',
  fallbackMerchantName = 'TIEN SALON',
): { nmid: string; merchantName: string } {
  const merchantTags = tags.filter((t) => Number(t.id) >= 26 && Number(t.id) <= 51);
  // Prioritize official national NMID tag (tag 51 / ID.CO.QRIS.WWW) matching ID\d{10,18}.
  const prioritized = [
    ...merchantTags.filter((t) => t.id === '51'),
    ...merchantTags.filter((t) => t.id !== '51'),
  ];
  let nmid = fallbackNmid;
  for (const tag of prioritized) {
    let foundOfficial = false;
    try {
      const subTags = parseEmvTlv(tag.value);
      const sub02 = subTags.find((s) => s.id === '02');
      if (sub02?.value && /^ID\d{10,18}$/.test(sub02.value)) {
        nmid = sub02.value;
        foundOfficial = true;
      } else if (sub02?.value && nmid === fallbackNmid && tag.id === '51') {
        nmid = sub02.value;
      }
    } catch {
      const match = tag.value.match(/ID\d{10,18}/);
      if (match) {
        nmid = match[0];
        foundOfficial = true;
      }
    }
    if (foundOfficial) break;
  }
  const nameTag = tags.find((t) => t.id === '59');
  return {
    nmid,
    merchantName: nameTag?.value || fallbackMerchantName,
  };
}

/**
 * Konversi payload QRIS Statis (Tag 01=11) menjadi QRIS dengan nominal transaksi (Tag 01=12, Tag 54)
 * beserta CRC-16/CCITT-FALSE terbaru (Tag 63).
 */
export function convertStaticToDynamicQris(
  staticPayload: string,
  amount: number,
  defaults?: { nmid?: string; merchantName?: string },
): DynamicQrisResult {
  const roundedAmount = Math.round(amount);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
    throw new Error('Nominal QRIS harus lebih besar dari 0');
  }

  const rawSource =
    staticPayload.trim() || buildFallbackStaticQris(defaults?.nmid, defaults?.merchantName);
  const parsed = parseEmvTlv(rawSource);

  const filtered = parsed.filter((t) => t.id !== '63' && t.id !== '54');

  let hasPointOfInitiation = false;
  const updated = filtered.map((t) => {
    if (t.id === '01') {
      hasPointOfInitiation = true;
      return { id: '01', value: '12' };
    }
    return t;
  });
  if (!hasPointOfInitiation) {
    updated.splice(1, 0, { id: '01', value: '12' });
  }

  const amountTag: EmvTag = { id: '54', value: String(roundedAmount) };
  const idx58 = updated.findIndex((t) => Number(t.id) >= 58);
  if (idx58 >= 0) {
    updated.splice(idx58, 0, amountTag);
  } else {
    updated.push(amountTag);
  }

  const withoutCrc = `${serializeEmvTlv(updated)}6304`;
  const crc = calculateCrc16Ccitt(withoutCrc);
  const dynamicPayload = withoutCrc + crc;
  const { nmid, merchantName } = extractMerchantInfo(
    updated,
    defaults?.nmid,
    defaults?.merchantName,
  );

  return {
    dynamicPayload,
    crc,
    nmid,
    merchantName,
    amount: roundedAmount,
  };
}

export function verifyQrisCrc(payload: string): boolean {
  const clean = payload.trim();
  if (clean.length < 8) return false;
  const crcIndex = clean.lastIndexOf('6304');
  if (crcIndex < 0 || crcIndex + 8 !== clean.length) return false;
  const dataPart = clean.slice(0, crcIndex + 4);
  const providedCrc = clean.slice(crcIndex + 4).toUpperCase();
  return calculateCrc16Ccitt(dataPart) === providedCrc;
}

/**
 * Mengalokasikan kode unik (1..999) agar total tagihan tidak bertabrakan dengan invoice aktif lain.
 */
export function allocateUniqueCode(
  baseAmount: number,
  activePayableAmounts: Set<number>,
): { uniqueCode: number; payableAmount: number } {
  const cleanBase = Math.max(1000, Math.round(baseAmount));
  const start = 101 + (cleanBase % 600);
  for (let offset = 0; offset < 999; offset += 1) {
    const code = ((start + offset) % 999) + 1;
    const candidate = cleanBase + code;
    if (!activePayableAmounts.has(candidate)) {
      return { uniqueCode: code, payableAmount: candidate };
    }
  }
  return { uniqueCode: 1, payableAmount: cleanBase + 1 };
}

export function extractAllRupiahAmountsFromNotification(text: string): number[] {
  if (!text || typeof text !== 'string') return [];

  const currencyPatterns = [
    /(?:Rp\.?|IDR)\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,9})(?:[.,](?:00|-))?/gi,
    /(?:sebesar|nominal|total|pembayaran|masuk|diterima|dibayar)\s*(?:Rp\.?|IDR)?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,9})(?:[.,](?:00|-))?/gi,
  ];

  const found: number[] = [];
  const seen = new Set<number>();

  for (const regex of currencyPatterns) {
    const matches = [...text.matchAll(regex)];
    for (const m of matches) {
      const rawNum = m[1];
      if (!rawNum) continue;
      const digitsOnly = rawNum.replace(/[.,]/g, '');
      const parsed = Number.parseInt(digitsOnly, 10);
      if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 100_000_000 && !seen.has(parsed)) {
        seen.add(parsed);
        found.push(parsed);
      }
    }
  }

  return found;
}

export function isIncomingPaymentNotification(title: string, body: string): boolean {
  const combined = `${title} ${body}`.toLowerCase();
  const strongIncoming =
    /(kamu menerima|anda menerima|berhasil menerima|dana masuk|uang masuk|pembayaran qris masuk|pembayaran diterima|berhasil diterima|diterima di|transaksi qris.*berhasil|pembayaran qris sebesar|dana bisnis)/i;
  if (strongIncoming.test(combined)) return true;

  const outgoingOrPromo =
    /(pembayaran ke\b|bayar ke\b|berhasil bayar|kirim uang|transfer ke\b|tarik saldo|beli pulsa|top\s?up|cashback|voucher|promo|diskon|tagihan listrik|pembayaran tagihan)/i;
  if (outgoingOrPromo.test(combined)) return false;

  const generalIncoming =
    /(menerima|diterima|masuk|dibayar|pembayaran qris|qris|merchant|pelunasan)/i;
  return generalIncoming.test(combined);
}

export function parseRawWebhookPayload(
  rawText: string,
  contentType: string,
  queryParams?: URLSearchParams,
): {
  sourceApp: string;
  title: string;
  body: string;
  amount?: number;
  receivedAt?: string;
} {
  const trimmed = rawText.trim();
  const ctLower = contentType.toLowerCase();

  const extractFromParams = (params: URLSearchParams) => {
    const rawAmount = params.get('amount');
    const parsedAmount = rawAmount ? Number.parseInt(rawAmount, 10) : Number.NaN;
    const receivedAt = params.get('receivedAt');
    return {
      sourceApp: (params.get('sourceApp') || 'MacroDroid').slice(0, 80),
      title: (params.get('title') || '').slice(0, 250),
      body: (params.get('body') || params.get('text') || params.get('message') || '').slice(
        0,
        2000,
      ),
      ...(Number.isFinite(parsedAmount) && parsedAmount > 0 ? { amount: parsedAmount } : {}),
      ...(receivedAt ? { receivedAt } : {}),
    };
  };

  if (
    ctLower.includes('application/x-www-form-urlencoded') ||
    (!trimmed.startsWith('{') && /(?:^|&)(?:body|text|message|sourceApp)=/i.test(trimmed))
  ) {
    return extractFromParams(new URLSearchParams(rawText));
  }

  if (trimmed.startsWith('{')) {
    const tryParse = (candidate: string): Record<string, unknown> | null => {
      try {
        const obj = JSON.parse(candidate) as unknown;
        return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    };

    const parsed = tryParse(trimmed) ?? tryParse(trimmed.replace(/\r?\n/g, ' '));
    if (parsed) {
      const rawAmount = parsed.amount;
      const numericAmount =
        typeof rawAmount === 'number'
          ? Math.round(rawAmount)
          : typeof rawAmount === 'string'
            ? Number.parseInt(rawAmount, 10)
            : Number.NaN;
      return {
        sourceApp: (typeof parsed.sourceApp === 'string' && parsed.sourceApp.trim()
          ? parsed.sourceApp
          : 'MacroDroid'
        ).slice(0, 80),
        title: (typeof parsed.title === 'string' ? parsed.title : '').slice(0, 250),
        body: (typeof parsed.body === 'string'
          ? parsed.body
          : typeof parsed.text === 'string'
            ? parsed.text
            : typeof parsed.message === 'string'
              ? parsed.message
              : ''
        ).slice(0, 2000),
        ...(Number.isFinite(numericAmount) && numericAmount > 0 ? { amount: numericAmount } : {}),
        ...(typeof parsed.receivedAt === 'string' ? { receivedAt: parsed.receivedAt } : {}),
      };
    }
  }

  if (!trimmed && queryParams) {
    const fromQuery = extractFromParams(queryParams);
    if (fromQuery.title || fromQuery.body || fromQuery.amount) {
      return fromQuery;
    }
  }

  return {
    sourceApp: 'Webhook-Relay',
    title: '',
    body: trimmed.slice(0, 2000),
  };
}

export async function generateQrisDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 340,
    color: {
      dark: '#1C0D16',
      light: '#FFFFFF',
    },
  });
}
