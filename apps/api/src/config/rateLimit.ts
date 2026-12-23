import rateLimit from 'express-rate-limit';

// In-memory limits are per API process. Only trust forwarding from a controlled ingress.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    type: 'about:blank#429',
    title: 'Terlalu banyak percobaan masuk',
    status: 429,
    detail: 'Terlalu banyak percobaan masuk, coba lagi beberapa saat lagi',
  },
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    type: 'about:blank#429',
    title: 'Terlalu banyak pendaftaran',
    status: 429,
    detail: 'Terlalu banyak permintaan pendaftaran, coba lagi beberapa saat lagi',
  },
});

const guestLimit = (limit: number, skipSuccessfulRequests: boolean) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      type: 'about:blank#429',
      title: 'Terlalu banyak permintaan',
      status: 429,
      detail: 'Terlalu banyak permintaan, coba lagi beberapa saat lagi',
    },
  });

/** Per account, because the web app forwards everyone from the same server address. */
export const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.auth.userId}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    type: 'about:blank#429',
    title: 'Terlalu banyak percobaan',
    status: 429,
    detail: 'Terlalu banyak percobaan, coba lagi beberapa saat lagi',
  },
});

// The web app calls the API server-side, so guests may share one IP. Keep these limits roomy.
export const guestCreateLimiter = guestLimit(30, false);
// Only wrong codes count: guessing is slowed down while payment status polling keeps working.
export const guestAccessLimiter = guestLimit(60, true);

export const postingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    type: 'about:blank#429',
    title: 'Terlalu banyak permintaan',
    status: 429,
    detail: 'Terlalu banyak permintaan, coba lagi beberapa saat lagi',
  },
});
