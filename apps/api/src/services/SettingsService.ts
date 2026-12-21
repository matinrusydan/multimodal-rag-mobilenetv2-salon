import dns from 'node:dns/promises';
import net from 'node:net';
import { env } from '../config/env';
import { settingsRepository } from '../repositories/SettingsRepository';
import { HttpError } from '../utils/problemDetails';

const GEMINI_KEY = 'gemini_api_key';
const CRAWL_TARGETS_KEY = 'crawl_targets';
const OPENAI_COMPATIBLE_KEY = 'openai_compatible';
const MASK = '••••••••';

export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  modelPrefix: string;
  model: string;
}

export interface OpenAICompatibleTestResult {
  valid: boolean;
  method: 'models' | 'chat' | 'validation';
  latencyMs: number;
  resolvedModel: string;
  modelCount?: number;
  models?: string[];
  error?: string;
}

export const DEFAULT_CRAWL_TARGETS = [
  'https://www.alodokter.com',
  'https://hellosehat.com/rambut/',
  'https://www.halodoc.com/artikel/tag/rambut',
  'https://www.healthline.com/health/hair-loss',
];

function maskKey(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) return '';
  if (value.length <= 8) return MASK;
  return `${value.slice(0, 4)}${MASK}${value.slice(-4)}`;
}

export function normalizePrefix(raw: string): string {
  return raw.trim().replace(/^\/+|\/+$/g, '');
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function resolvePrefixedModel(prefix: string, model: string): string {
  const cleanPrefix = normalizePrefix(prefix);
  const cleanModel = model.trim().replace(/^\/+/, '');
  if (!cleanModel) return '';
  if (!cleanPrefix) return cleanModel;
  if (cleanModel.startsWith(`${cleanPrefix}/`)) return cleanModel;
  return `${cleanPrefix}/${cleanModel}`;
}

export function validateOpenAIBaseUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new HttpError(400, 'Base URL wajib diisi.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpError(400, 'Format Base URL tidak valid.');
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new HttpError(
      400,
      'Base URL harus berupa URL http(s) yang valid tanpa kredensial, query, atau fragment.',
    );
  }
  return parsed;
}

function stripIpv6Brackets(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

function isLoopbackHostname(hostname: string): boolean {
  const host = stripIpv6Brackets(hostname);
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  let clean = ip.trim().toLowerCase();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice('::ffff:'.length);
  }

  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (version === 6) {
    if (clean === '::' || clean === '::1') return true;
    const firstHextet = Number.parseInt(clean.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    return false;
  }

  return false;
}

async function assertSafeUpstreamHost(url: URL): Promise<void> {
  if (env.NODE_ENV !== 'production') return;

  const host = stripIpv6Brackets(url.hostname);
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new HttpError(400, 'Host lokal/internal tidak diizinkan pada mode produksi.');
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateOrLoopbackIp(host)) {
      throw new HttpError(
        400,
        'Alamat IP privat atau loopback tidak diizinkan pada mode produksi.',
      );
    }
    return;
  }

  const records = await dns.lookup(host, { all: true });
  if (records.length === 0 || records.some((record) => isPrivateOrLoopbackIp(record.address))) {
    throw new HttpError(
      400,
      'Host tujuan mengarah ke IP privat atau loopback yang tidak diizinkan.',
    );
  }
}

function parseOpenAICompatibleValue(raw: unknown): OpenAICompatibleConfig {
  let obj: Record<string, unknown> | null = null;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  } else if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const decoded: unknown = JSON.parse(raw);
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        obj = decoded as Record<string, unknown>;
      }
    } catch {
      obj = null;
    }
  }
  return {
    baseUrl: typeof obj?.baseUrl === 'string' ? normalizeBaseUrl(obj.baseUrl) : '',
    apiKey: typeof obj?.apiKey === 'string' ? obj.apiKey.trim() : '',
    modelPrefix: typeof obj?.modelPrefix === 'string' ? normalizePrefix(obj.modelPrefix) : '',
    model: typeof obj?.model === 'string' ? obj.model.trim() : '',
  };
}

function maskOpenAICompatible(config: OpenAICompatibleConfig) {
  return {
    baseUrl: config.baseUrl,
    apiKey: maskKey(config.apiKey),
    hasApiKey: config.apiKey.length > 0,
    modelPrefix: config.modelPrefix,
    model: config.model,
    resolvedModel: resolvePrefixedModel(config.modelPrefix, config.model),
  };
}

function parseModelIds(payload: unknown, prefix: string): { total: number; models: string[] } {
  let rawList: unknown[] = [];
  if (Array.isArray(payload)) {
    rawList = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidate = obj.data ?? obj.models ?? obj.results;
    if (Array.isArray(candidate)) {
      rawList = candidate;
    }
  }

  const seen = new Set<string>();
  for (const item of rawList) {
    let id = '';
    if (typeof item === 'string') {
      id = item.trim();
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const rawId = rec.id ?? rec.model ?? rec.name;
      if (typeof rawId === 'string') {
        id = rawId.trim();
      }
    }
    if (id) {
      seen.add(id);
    }
  }

  const all = Array.from(seen);
  const cleanPrefix = normalizePrefix(prefix);
  all.sort((a, b) => {
    if (cleanPrefix) {
      const aMatch = a.startsWith(`${cleanPrefix}/`) ? 0 : 1;
      const bMatch = b.startsWith(`${cleanPrefix}/`) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    return a.localeCompare(b);
  });

  return {
    total: all.length,
    models: all.slice(0, 100),
  };
}

function formatConnectionError(error: unknown): string {
  if (error instanceof HttpError) {
    return error.message;
  }
  const errObj = error as {
    name?: string;
    message?: string;
    cause?: { code?: string };
    code?: string;
  };
  if (errObj?.name === 'TimeoutError' || errObj?.name === 'AbortError') {
    return 'Waktu tunggu koneksi habis (>10–15 detik) — gateway tidak merespons.';
  }
  const code = errObj?.cause?.code ?? errObj?.code;
  switch (code) {
    case 'ECONNREFUSED':
      return 'Koneksi ditolak — layanan gateway offline atau port tidak terjangkau.';
    case 'ENOTFOUND':
      return 'Domain gateway tidak ditemukan (DNS lookup gagal).';
    case 'ETIMEDOUT':
      return 'Koneksi ke gateway timeout.';
    case 'CERT_HAS_EXPIRED':
      return 'Sertifikat SSL gateway telah kedaluwarsa.';
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
      return 'Verifikasi sertifikat SSL gateway gagal.';
    default:
      return code
        ? `Gagal terhubung ke gateway (${code}).`
        : 'Gagal terhubung ke gateway. Periksa Base URL dan konektivitas jaringan.';
  }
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
  /** Semua settings untuk admin (apiKey sensitif di-mask). */
  async listForAdmin(): Promise<Array<{ key: string; value: unknown }>> {
    const rows = await settingsRepository.list();
    const mapped = rows.map((r) => {
      if (r.key === GEMINI_KEY) {
        return { key: r.key, value: maskKey(r.value) };
      }
      if (r.key === OPENAI_COMPATIBLE_KEY) {
        return { key: r.key, value: maskOpenAICompatible(parseOpenAICompatibleValue(r.value)) };
      }
      return { key: r.key, value: r.value };
    });

    const crawlRow = mapped.find((r) => r.key === CRAWL_TARGETS_KEY);
    if (!crawlRow) {
      mapped.push({ key: CRAWL_TARGETS_KEY, value: [...DEFAULT_CRAWL_TARGETS] });
    } else if (!Array.isArray(crawlRow.value) || crawlRow.value.length === 0) {
      crawlRow.value = [...DEFAULT_CRAWL_TARGETS];
    }

    const openaiRow = mapped.find((r) => r.key === OPENAI_COMPATIBLE_KEY);
    if (!openaiRow) {
      mapped.push({
        key: OPENAI_COMPATIBLE_KEY,
        value: maskOpenAICompatible({
          baseUrl: normalizeBaseUrl(process.env.OPENAI_BASE_URL ?? ''),
          apiKey: (process.env.OPENAI_API_KEY ?? '').trim(),
          modelPrefix: normalizePrefix(process.env.OPENAI_MODEL_PREFIX ?? ''),
          model: (process.env.OPENAI_MODEL ?? '').trim(),
        }),
      });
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

      if (e.key === OPENAI_COMPATIBLE_KEY && e.value && typeof e.value === 'object') {
        const existing = parseOpenAICompatibleValue(
          await settingsRepository.get(OPENAI_COMPATIBLE_KEY),
        );
        const incoming = e.value as Record<string, unknown>;
        const baseUrl =
          typeof incoming.baseUrl === 'string'
            ? normalizeBaseUrl(incoming.baseUrl)
            : existing.baseUrl;
        if (baseUrl) {
          validateOpenAIBaseUrl(baseUrl);
        }

        const modelPrefix =
          typeof incoming.modelPrefix === 'string'
            ? normalizePrefix(incoming.modelPrefix)
            : existing.modelPrefix;
        const model = typeof incoming.model === 'string' ? incoming.model.trim() : existing.model;

        let apiKey = existing.apiKey;
        if (incoming.clearApiKey === true) {
          apiKey = '';
        } else if (
          typeof incoming.apiKey === 'string' &&
          incoming.apiKey.trim().length > 0 &&
          !incoming.apiKey.includes(MASK)
        ) {
          apiKey = incoming.apiKey.trim();
        }

        await settingsRepository.upsert(e.key, {
          baseUrl,
          apiKey,
          modelPrefix,
          model,
        });
        shouldInvalidateAi = true;
        continue;
      }

      await settingsRepository.upsert(e.key, e.value);
      if (e.key === GEMINI_KEY || e.key === CRAWL_TARGETS_KEY || e.key === OPENAI_COMPATIBLE_KEY) {
        shouldInvalidateAi = true;
      }
    }
    if (shouldInvalidateAi) {
      await notifyAiSettingsInvalidated();
    }
  }

  /** Uji koneksi ke gateway OpenAI-compatible (/models lalu fallback /chat/completions). */
  async testOpenAICompatibleConnection(input: {
    baseUrl?: string;
    apiKey?: string;
    modelPrefix?: string;
    model?: string;
    testInference?: boolean;
  }): Promise<OpenAICompatibleTestResult> {
    const saved = parseOpenAICompatibleValue(await settingsRepository.get(OPENAI_COMPATIBLE_KEY));
    const baseUrl =
      input.baseUrl !== undefined
        ? normalizeBaseUrl(input.baseUrl)
        : normalizeBaseUrl(saved.baseUrl || process.env.OPENAI_BASE_URL || '');
    const modelPrefix =
      input.modelPrefix !== undefined
        ? normalizePrefix(input.modelPrefix)
        : normalizePrefix(saved.modelPrefix || process.env.OPENAI_MODEL_PREFIX || '');
    const model =
      input.model !== undefined
        ? input.model.trim()
        : (saved.model || process.env.OPENAI_MODEL || '').trim();
    const resolvedModel = resolvePrefixedModel(modelPrefix, model);

    const incomingKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    const apiKey =
      incomingKey.length > 0 && !incomingKey.includes(MASK)
        ? incomingKey
        : saved.apiKey || (process.env.OPENAI_API_KEY ?? '').trim();

    if (!baseUrl) {
      return {
        valid: false,
        method: 'validation',
        latencyMs: 0,
        resolvedModel,
        error: 'Base URL wajib diisi.',
      };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = validateOpenAIBaseUrl(baseUrl);
      await assertSafeUpstreamHost(parsedUrl);
    } catch (error) {
      return {
        valid: false,
        method: 'validation',
        latencyMs: 0,
        resolvedModel,
        error: formatConnectionError(error),
      };
    }

    if (!apiKey && !isLoopbackHostname(parsedUrl.hostname)) {
      return {
        valid: false,
        method: 'validation',
        latencyMs: 0,
        resolvedModel,
        error: 'API Key wajib diisi untuk gateway non-lokal.',
      };
    }

    const endpointBase = normalizeBaseUrl(baseUrl).replace(/\/chat\/completions$/i, '');
    const modelsUrl = `${endpointBase}/models`;
    const chatUrl = `${endpointBase}/chat/completions`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const started = Date.now();
    try {
      if (!(input.testInference && resolvedModel)) {
        const res = await fetch(modelsUrl, {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(10_000),
          redirect: 'error',
        });

        if (res.ok) {
          const payload: unknown = await res.json().catch(() => null);
          const { total, models } = parseModelIds(payload, modelPrefix);
          return {
            valid: true,
            method: 'models',
            latencyMs: Date.now() - started,
            resolvedModel,
            modelCount: total,
            models,
          };
        }

        await res.body?.cancel().catch(() => undefined);
        if (res.status === 401 || res.status === 403) {
          return {
            valid: false,
            method: 'models',
            latencyMs: Date.now() - started,
            resolvedModel,
            error: 'API Key ditolak atau tidak memiliki izin (HTTP 401/403).',
          };
        }
      }

      if (!resolvedModel) {
        return {
          valid: false,
          method: 'models',
          latencyMs: Date.now() - started,
          resolvedModel,
          error:
            'Endpoint /models tidak tersedia. Isi Model Prefix / Model ID lalu coba lagi untuk uji /chat/completions.',
        };
      }

      const chatStarted = Date.now();
      const chatRes = await fetch(chatUrl, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: resolvedModel,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
        }),
        signal: AbortSignal.timeout(15_000),
        redirect: 'error',
      });
      await chatRes.body?.cancel().catch(() => undefined);
      const latencyMs = Date.now() - chatStarted;

      if (chatRes.ok) {
        return {
          valid: true,
          method: 'chat',
          latencyMs,
          resolvedModel,
        };
      }

      let statusError = `Gateway mengembalikan status HTTP ${chatRes.status}.`;
      if (chatRes.status === 401 || chatRes.status === 403) {
        statusError = 'API Key ditolak atau tidak memiliki izin (HTTP 401/403).';
      } else if (chatRes.status === 400 || chatRes.status === 422) {
        statusError = 'Model tidak valid atau payload ditolak gateway.';
      } else if (chatRes.status === 404) {
        statusError = 'Endpoint /chat/completions atau model tidak ditemukan (HTTP 404).';
      } else if (chatRes.status === 429) {
        statusError =
          'Rate limit atau kuota API Key tercapai (HTTP 429). Coba lagi nanti atau ganti model.';
      } else if (chatRes.status === 503) {
        statusError =
          'Model sedang mengalami lonjakan trafik / high demand (HTTP 503). Coba lagi atau pilih model lain (mis. gemini-3-flash-preview / gemini-flash-lite-latest).';
      } else if (chatRes.status >= 500) {
        statusError = `Server gateway LLM sedang bermasalah (HTTP ${chatRes.status}).`;
      }

      return {
        valid: false,
        method: 'chat',
        latencyMs,
        resolvedModel,
        error: statusError,
      };
    } catch (error) {
      return {
        valid: false,
        method: input.testInference ? 'chat' : 'models',
        latencyMs: Date.now() - started,
        resolvedModel,
        error: formatConnectionError(error),
      };
    }
  }
}

export const settingsService = new SettingsService();
