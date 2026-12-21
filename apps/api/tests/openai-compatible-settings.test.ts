import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const repoMocks = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('dotenv', () => ({ config: vi.fn() }));
vi.mock('../src/repositories/SettingsRepository', () => ({
  settingsRepository: {
    list: repoMocks.list,
    get: repoMocks.get,
    upsert: repoMocks.upsert,
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('DATABASE_URL', 'postgresql://fixture:fixture@127.0.0.1:1/never_connect');
  vi.stubEnv('JWT_SECRET', 'test-jwt-secret-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');
  vi.stubEnv('AI_INTERNAL_TOKEN', 'test-internal-token-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');
  vi.stubEnv('AI_URL', 'http://127.0.0.1:5000');
  vi.stubEnv('TRUST_PROXY', 'false');
  vi.stubEnv('OPENAI_BASE_URL', '');
  vi.stubEnv('OPENAI_API_KEY', '');
  vi.stubEnv('OPENAI_MODEL_PREFIX', '');
  vi.stubEnv('OPENAI_MODEL', '');
  repoMocks.list.mockResolvedValue([]);
  repoMocks.get.mockResolvedValue(null);
  repoMocks.upsert.mockResolvedValue(undefined);
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('OpenAI-compatible settings service & routes', () => {
  it('normalizes model prefix and avoids double-prefixing', async () => {
    const { normalizePrefix, resolvePrefixedModel } = await import(
      '../src/services/SettingsService'
    );
    expect(normalizePrefix(' /oc-prod/ ')).toBe('oc-prod');
    expect(resolvePrefixedModel('oc-prod', 'gpt-4o-mini')).toBe('oc-prod/gpt-4o-mini');
    expect(resolvePrefixedModel('/oc-prod/', '/oc-prod/gpt-4o-mini')).toBe('oc-prod/gpt-4o-mini');
    expect(resolvePrefixedModel('', 'gpt-4o-mini')).toBe('gpt-4o-mini');
    expect(resolvePrefixedModel('oc-prod', '')).toBe('');
  });

  it('masks apiKey in listForAdmin, preserves masked key on update, and invalidates AI cache', async () => {
    repoMocks.list.mockResolvedValueOnce([
      {
        id: 1,
        key: 'openai_compatible',
        value: {
          baseUrl: 'https://openrouter.ai/api/v1',
          apiKey: 'sk-super-secret-value-1234',
          modelPrefix: 'or-prod',
          model: 'openai/gpt-4o-mini',
        },
        created_at: '',
        updated_at: '',
      },
    ]);

    const { settingsService } = await import('../src/services/SettingsService');
    const rows = await settingsService.listForAdmin();
    const oa = rows.find((row) => row.key === 'openai_compatible')?.value as Record<
      string,
      unknown
    >;

    expect(oa.apiKey).toBe('sk-s••••••••1234');
    expect(JSON.stringify(oa)).not.toContain('sk-super-secret-value-1234');
    expect(oa.hasApiKey).toBe(true);
    expect(oa.resolvedModel).toBe('or-prod/openai/gpt-4o-mini');

    repoMocks.get.mockResolvedValueOnce({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-super-secret-value-1234',
      modelPrefix: 'or-prod',
      model: 'openai/gpt-4o-mini',
    });
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ok: true }));

    await settingsService.update([
      {
        key: 'openai_compatible',
        value: {
          baseUrl: 'https://gateway.example.test/v1/',
          apiKey: 'sk-s••••••••1234',
          modelPrefix: '/gw/',
          model: 'gpt-4.1-mini',
        },
      },
    ]);

    expect(repoMocks.upsert).toHaveBeenCalledWith('openai_compatible', {
      baseUrl: 'https://gateway.example.test/v1',
      apiKey: 'sk-super-secret-value-1234',
      modelPrefix: 'gw',
      model: 'gpt-4.1-mini',
    });
    expect(fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:5000/ai/settings/invalidate',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-Internal-Token': 'test-internal-token-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
        }),
      }),
    );

    repoMocks.get.mockResolvedValueOnce({
      baseUrl: 'https://gateway.example.test/v1',
      apiKey: 'sk-super-secret-value-1234',
      modelPrefix: 'gw',
      model: 'gpt-4.1-mini',
    });
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ok: true }));

    await settingsService.update([
      {
        key: 'openai_compatible',
        value: {
          baseUrl: 'https://gateway.example.test/v1',
          clearApiKey: true,
          modelPrefix: 'gw',
          model: 'gpt-4.1-mini',
        },
      },
    ]);

    expect(repoMocks.upsert).toHaveBeenLastCalledWith('openai_compatible', {
      baseUrl: 'https://gateway.example.test/v1',
      apiKey: '',
      modelPrefix: 'gw',
      model: 'gpt-4.1-mini',
    });
  });

  it('tests connection via /models and sorts prefix-matching models first', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        data: [{ id: 'zeta/model-b' }, { id: 'oc-prod/gpt-4o-mini' }, { id: 'alpha/model-a' }],
      }),
    );

    const { settingsService } = await import('../src/services/SettingsService');
    const result = await settingsService.testOpenAICompatibleConnection({
      baseUrl: 'https://gateway.example.test/v1',
      apiKey: 'sk-gateway-123',
      modelPrefix: 'oc-prod',
      model: 'gpt-4o-mini',
    });

    expect(result.valid).toBe(true);
    expect(result.method).toBe('models');
    expect(result.resolvedModel).toBe('oc-prod/gpt-4o-mini');
    expect(result.modelCount).toBe(3);
    expect(result.models?.[0]).toBe('oc-prod/gpt-4o-mini');
    expect(fetch).toHaveBeenCalledWith(
      'https://gateway.example.test/v1/models',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer sk-gateway-123' }),
      }),
    );
  });

  it('stops immediately on 401 without calling /chat/completions or leaking apiKey', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('bad key sk-secret-never-leak', { status: 401 }),
    );

    const { settingsService } = await import('../src/services/SettingsService');
    const result = await settingsService.testOpenAICompatibleConnection({
      baseUrl: 'https://gateway.example.test/v1',
      apiKey: 'sk-secret-never-leak',
      modelPrefix: 'oc-prod',
      model: 'gpt-4o-mini',
    });

    expect(result.valid).toBe(false);
    expect(result.method).toBe('models');
    expect(result.error).toContain('401');
    expect(JSON.stringify(result)).not.toContain('sk-secret-never-leak');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to POST /chat/completions when /models returns 404', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response('Not found', { status: 404 }))
      .mockResolvedValueOnce(
        Response.json({ choices: [{ message: { content: 'ok' } }] }, { status: 200 }),
      );

    const { settingsService } = await import('../src/services/SettingsService');
    const result = await settingsService.testOpenAICompatibleConnection({
      baseUrl: 'https://gateway.example.test/v1',
      apiKey: 'sk-fallback-key',
      modelPrefix: 'oc-prod',
      model: 'gpt-4o-mini',
    });

    expect(result.valid).toBe(true);
    expect(result.method).toBe('chat');
    expect(result.resolvedModel).toBe('oc-prod/gpt-4o-mini');
    expect(fetch).toHaveBeenCalledTimes(2);
    const chatInit = vi.mocked(fetch).mock.calls[1][1];
    expect(JSON.parse(String(chatInit?.body))).toMatchObject({
      model: 'oc-prod/gpt-4o-mini',
      max_tokens: 1,
    });
  });

  it.each(['http://169.254.169.254/v1', 'http://127.0.0.1:20128/v1'])(
    'blocks private/loopback URL %s in production via SSRF guard',
    async (blockedUrl) => {
      vi.stubEnv('NODE_ENV', 'production');
      const { settingsService } = await import('../src/services/SettingsService');
      const result = await settingsService.testOpenAICompatibleConnection({
        baseUrl: blockedUrl,
        apiKey: 'sk-prod-test',
        modelPrefix: 'xr',
        model: 'gpt-4o-mini',
      });

      expect(result.valid).toBe(false);
      expect(result.method).toBe('validation');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('rejects /api/analyze uploads larger than 4 MB with HTTP 413 Problem Details', async () => {
    const analyzeRoutes = (await import('../src/routes/analyze.routes')).default;
    const { errorHandler } = await import('../src/middleware/errorHandler');
    const app = express();
    app.use('/api/analyze', analyzeRoutes);
    app.use(errorHandler);

    const oversized = Buffer.alloc(4 * 1024 * 1024 + 128, 0xff);
    const res = await request(app)
      .post('/api/analyze')
      .attach('image', oversized, { filename: 'large.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({
      status: 413,
      title: 'Ukuran berkas terlalu besar',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns descriptive HTTP 503 high-demand error on testInference', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('high demand', { status: 503 }));

    const { settingsService } = await import('../src/services/SettingsService');
    const result = await settingsService.testOpenAICompatibleConnection({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      apiKey: 'AIza-test-key',
      model: 'gemini-3.1-flash-lite',
      testInference: true,
    });

    expect(result.valid).toBe(false);
    expect(result.method).toBe('chat');
    expect(result.error).toContain('HTTP 503');
    expect(result.error).toContain('high demand');
  });
});
