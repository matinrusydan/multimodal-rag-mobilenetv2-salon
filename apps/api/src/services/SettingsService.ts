import { env } from '../config/env';
import { settingsRepository } from '../repositories/SettingsRepository';

const GEMINI_KEY = 'gemini_api_key';
const CRAWL_TARGETS_KEY = 'crawl_targets';
const MASK = '••••••••';

export const DEFAULT_CRAWL_TARGETS = [
  'https://www.alodokter.com',
  'https://hellosehat.com/rambut/',
  'https://www.halodoc.com/artikel/tag/rambut',
  'https://www.healthline.com/health/hair-loss',
];

function maskKey(value: unknown): unknown {
  if (typeof value !== 'string' || value.length === 0) return '';
  return `${value.slice(0, 4)}${MASK}${value.slice(-4)}`;
}

async function notifyAiSettingsInvalidated(): Promise<void> {
  try {
    const base = env.AI_URL.replace(/\/+$/, '');
    await fetch(`${base}/ai/settings/invalidate`, {
      method: 'POST',
      headers: {
        'X-Internal-Token': env.AI_INTERNAL_TOKEN,
      },
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Best-effort cache invalidation: DB write already succeeded.
  }
}

export class SettingsService {
  /** Semua settings untuk admin (gemini_api_key di-mask). */
  async listForAdmin(): Promise<Array<{ key: string; value: unknown }>> {
    const rows = await settingsRepository.list();
    const mapped = rows.map((r) => ({
      key: r.key,
      value: r.key === GEMINI_KEY ? maskKey(r.value) : r.value,
    }));

    const crawlRow = mapped.find((r) => r.key === CRAWL_TARGETS_KEY);
    if (!crawlRow) {
      mapped.push({ key: CRAWL_TARGETS_KEY, value: [...DEFAULT_CRAWL_TARGETS] });
    } else if (!Array.isArray(crawlRow.value) || crawlRow.value.length === 0) {
      crawlRow.value = [...DEFAULT_CRAWL_TARGETS];
    }

    return mapped;
  }

  /** Hanya setting publik (untuk landing): site_info. */
  async publicSettings(): Promise<Record<string, unknown>> {
    return {
      site: (await settingsRepository.get('site')) ?? null,
    };
  }

  /** Nilai mentah gemini key (untuk dipakai apps/ai). */
  async geminiKey(): Promise<string | null> {
    const v = await settingsRepository.get(GEMINI_KEY);
    return typeof v === 'string' && v.length > 0 ? v : null;
  }

  /** Nilai mentah setting apapun (internal / apps/ai). */
  async rawGet(key: string): Promise<unknown> {
    const val = await settingsRepository.get(key);
    if (key === CRAWL_TARGETS_KEY && (!Array.isArray(val) || val.length === 0)) {
      return [...DEFAULT_CRAWL_TARGETS];
    }
    return val;
  }

  async update(entries: Array<{ key: string; value: unknown }>): Promise<void> {
    let shouldInvalidateAi = false;
    for (const e of entries) {
      // Jangan timpa key bila nilainya masih masked (tidak diubah).
      if (e.key === GEMINI_KEY && typeof e.value === 'string' && e.value.includes(MASK)) {
        continue;
      }
      await settingsRepository.upsert(e.key, e.value);
      if (e.key === GEMINI_KEY || e.key === CRAWL_TARGETS_KEY) {
        shouldInvalidateAi = true;
      }
    }
    if (shouldInvalidateAi) {
      await notifyAiSettingsInvalidated();
    }
  }
}

export const settingsService = new SettingsService();
