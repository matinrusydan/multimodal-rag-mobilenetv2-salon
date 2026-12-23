import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { HttpError } from '../utils/problemDetails';
import { requireAuth } from './requireAuth';

/**
 * Authenticate internal service calls (dari apps/ai brain engine) via header
 * `X-Internal-Token`. Bila cocok, set `req.auth` sebagai konteks superadmin
 * internal agar boleh mengakses endpoint ringkasan data untuk agent admin.
 */
export const internalAuth: RequestHandler = (req, _res, next) => {
  const token = req.headers['x-internal-token'];
  if (typeof token === 'string' && token && token === env.AI_INTERNAL_TOKEN) {
    req.auth = {
      userId: 0,
      name: 'internal-brain-engine',
      email: 'internal@local',
      type: 0, // superadmin internal
      permissions: ['*'],
      roles: ['INTERNAL'],
    };
    next();
    return;
  }
  next(new HttpError(401, 'Token internal tidak valid'));
};

/**
 * Guard: izinkan bila (1) user login via JWT Bearer yang valid, ATAU (2) memakai
 * X-Internal-Token yang valid (brain engine). Dipakai untuk endpoint ringkasan
 * yang bisa diakses admin ber-JWT maupun agent internal.
 */
export const requireAuthOrInternal: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;

  // Tanpa Bearer -> coba token internal (brain engine).
  if (!header?.startsWith('Bearer ')) {
    internalAuth(req, _res, next);
    return;
  }

  // Dengan Bearer -> autentikasi user yang sama persis dengan requireAuth.
  requireAuth(req, _res, next);
};
