import type { NextRequest } from 'next/server';

import { ApiError, getBackendUrl, problem, routeError, routeOk } from '@/lib/backend';

export const maxDuration = 120;

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const image = formData.get('image');
    if (!(image instanceof File)) {
      return routeError(problem(400, 'Permintaan tidak valid', 'Gambar wajib diunggah.'));
    }
    if (image.size > MAX_UPLOAD_BYTES) {
      return routeError(
        problem(413, 'Ukuran gambar terlalu besar', 'Ukuran gambar maksimal 4 MB.'),
      );
    }

    const forward = new FormData();
    forward.append('image', image);

    const res = await fetch(`${getBackendUrl()}/api/analyze`, {
      method: 'POST',
      body: forward,
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => null)) as {
      data?: unknown;
      title?: string;
      detail?: string;
    } | null;
    if (!res.ok) {
      throw new ApiError(res.status, body?.title ?? 'Terjadi kesalahan', body?.detail);
    }
    return routeOk(body?.data);
  } catch (error) {
    return routeError(error);
  }
}
