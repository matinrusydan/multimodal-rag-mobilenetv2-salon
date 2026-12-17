// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock('@/lib/web-session', () => ({ getSession }));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('BACKEND_URL', 'https://backend.example.test');
  vi.stubGlobal('fetch', fetchMock.mockReset());
  getSession.mockReset().mockResolvedValue({ token: 'test-token' });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('/api/analyze', () => {
  it('meneruskan unggahan gambar ke backend /api/analyze', async () => {
    const { POST } = await import('./analyze/route');
    const fakeData = {
      hairType: { label: 'lurus', confidence: 0.98 },
      hairLength: { label: 'menengah', confidence: 0.85 },
      status: 'ok',
    };
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: fakeData }),
    });

    const formData = new FormData();
    const file = new File(['fake-image-bytes'], 'hair.jpg', { type: 'image/jpeg' });
    formData.append('image', file);

    const request = new NextRequest('https://web.example.test/api/analyze', {
      method: 'POST',
      body: formData,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: fakeData });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://backend.example.test/api/analyze',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('menolak permintaan tanpa gambar dengan 400', async () => {
    const { POST } = await import('./analyze/route');
    const formData = new FormData();
    const request = new NextRequest('https://web.example.test/api/analyze', {
      method: 'POST',
      body: formData,
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      title: 'Permintaan tidak valid',
      detail: 'Gambar wajib diunggah.',
    });
  });

  it('menolak gambar melebihi 4 MB dengan status 413', async () => {
    const { POST } = await import('./analyze/route');
    const formData = new FormData();
    const oversized = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'huge.jpg', {
      type: 'image/jpeg',
    });
    formData.append('image', oversized);

    const request = new NextRequest('https://web.example.test/api/analyze', {
      method: 'POST',
      body: formData,
    });
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({
      title: 'Ukuran gambar terlalu besar',
      detail: 'Ukuran gambar maksimal 4 MB.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('/api/chat', () => {
  it('meneruskan chat dan contextId dengan deadline di atas 90 detik', async () => {
    const { POST, maxDuration } = await import('./chat/route');
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const data = { reply: 'Halo', contextId: 'next-context', sources: [{ file: 'care.md' }] };
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data }) });
    const request = new NextRequest('https://web.example.test/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Halo', contextId: 'old-context' }),
    });
    const response = await POST(request);
    expect(await response.json()).toEqual({ ok: true, data });
    expect(timeout).toHaveBeenCalledWith(100_000);
    expect(maxDuration).toBe(120);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      message: 'Halo',
      contextId: 'old-context',
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://backend.example.test/api/chat');
  });

  it('mempertahankan validasi pesan kosong dan status upstream', async () => {
    const { POST } = await import('./chat/route');
    const empty = await POST(
      new NextRequest('https://web.example.test/api/chat', {
        method: 'POST',
        body: '{}',
      }),
    );
    expect(empty.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({ title: 'Terlalu sering', detail: 'Coba nanti.' }),
    });
    const limited = await POST(
      new NextRequest('https://web.example.test/api/chat', {
        method: 'POST',
        body: '{"message":"Halo"}',
      }),
    );
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ detail: 'Coba nanti.' });
  });

  it('mengembalikan 504 Problem Details pada timeout', async () => {
    const { POST } = await import('./chat/route');
    fetchMock.mockRejectedValueOnce(new DOMException('expired', 'TimeoutError'));
    const response = await POST(
      new NextRequest('https://web.example.test/api/chat', {
        method: 'POST',
        body: '{"message":"Halo"}',
      }),
    );
    expect(response.status).toBe(504);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
  });
});

describe('/api/admin/agent', () => {
  it('memakai deadline agent saja dan mempertahankan auth, body, serta query', async () => {
    const { POST, GET, maxDuration } = await import('./admin/[...path]/route');
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { reply: 'Halo admin' } }),
    });
    const request = new NextRequest('https://web.example.test/api/admin/agent?mode=test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"message":"Halo"}',
    });
    const response = await POST(request, { params: Promise.resolve({ path: ['agent'] }) });
    expect(response.status).toBe(200);
    expect(maxDuration).toBe(120);
    expect(timeout).toHaveBeenCalledWith(100_000);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://backend.example.test/api/agent?mode=test',
      expect.objectContaining({
        body: '{"message":"Halo"}',
        signal: expect.any(AbortSignal),
        headers: expect.objectContaining({ authorization: 'Bearer test-token' }),
      }),
    );
    timeout.mockClear();
    await GET(new NextRequest('https://web.example.test/api/admin/users'), {
      params: Promise.resolve({ path: ['users'] }),
    });
    expect(timeout).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[1][1].signal).toBeUndefined();
  });

  it('tidak menghubungi backend tanpa session', async () => {
    const { POST } = await import('./admin/[...path]/route');
    getSession.mockResolvedValueOnce(null);
    const response = await POST(new NextRequest('https://web.example.test/api/admin/agent'), {
      params: Promise.resolve({ path: ['agent'] }),
    });
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mempertahankan error upstream dan timeout saat membaca body agent', async () => {
    const { POST } = await import('./admin/[...path]/route');
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ title: 'Akses ditolak', detail: 'Izin diperlukan.' }),
    });
    const denied = await POST(new NextRequest('https://web.example.test/api/admin/agent'), {
      params: Promise.resolve({ path: ['agent'] }),
    });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ detail: 'Izin diperlukan.' });

    const controller = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(controller.signal);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        controller.abort(new DOMException('expired', 'TimeoutError'));
        throw controller.signal.reason;
      },
    });
    const timedOut = await POST(new NextRequest('https://web.example.test/api/admin/agent'), {
      params: Promise.resolve({ path: ['agent'] }),
    });
    expect(timedOut.status).toBe(504);
  });

  it.each(['AbortError', 'TimeoutError'])('mengembalikan 504 untuk %s', async (name) => {
    const { POST } = await import('./admin/[...path]/route');
    fetchMock.mockRejectedValueOnce(new DOMException('expired', name));
    const response = await POST(new NextRequest('https://web.example.test/api/admin/agent'), {
      params: Promise.resolve({ path: ['agent'] }),
    });
    expect(response.status).toBe(504);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
  });
});
