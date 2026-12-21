import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { z } from 'zod';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(configDir, '../..');
const repoRoot = path.resolve(apiDir, '../..');

const externalEnv = { ...process.env };
const envFiles = [
  path.join(repoRoot, '.env'),
  path.join(apiDir, '.env'),
  path.join(repoRoot, '.env.local'),
  path.join(apiDir, '.env.local'),
];

for (const envPath of envFiles) {
  if (existsSync(envPath)) {
    config({ path: envPath, override: true });
  }
}

for (const [key, value] of Object.entries(externalEnv)) {
  if (value !== undefined) {
    process.env[key] = value;
  }
}

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(4000),
    HOST: z.string().default('127.0.0.1'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
    DATABASE_URL_UNPOOLED: z.string().optional(),
    DB_CLIENT: z.string().default('postgres'),
    DB_POOL_MIN: z.coerce.number().default(0),
    DB_POOL_MAX: z.coerce.number().default(10),
    JWT_SECRET: z.string().min(1, 'JWT_SECRET wajib diisi'),
    JWT_EXPIRES_IN: z.string().default('1d'),
    SECURITY_ENFORCE_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    // Hop counts require a fixed ingress topology and no direct public access to the API.
    TRUST_PROXY: z
      .enum(['false', '1', '2', '3', '4', '5'])
      .default('false')
      .transform((value) => (value === 'false' ? false : Number(value))),
    AI_URL: z.string().default('http://127.0.0.1:5000'),
    AI_INTERNAL_TOKEN: z.string().default('dev-internal-token-change-me'),
    QRIS_PROVIDER: z.string().default('static-dynamic-webhook'),
    QRIS_STATIC_PAYLOAD: z.string().default(''),
    QRIS_MERCHANT_NMID: z.string().default('ID1026562587471'),
    QRIS_MERCHANT_NAME: z.string().default('TIEN SALON'),
    QRIS_WEBHOOK_SECRET: z.string().default(''),
    TELEGRAM_BOT_TOKEN: z.string().default(''),
    TELEGRAM_CHAT_ID: z.string().default(''),
    TELEGRAM_WEBHOOK_SECRET: z.string().default(''),
    TELEGRAM_POLLING_ENABLED: z.enum(['true', 'false']).optional(),
    PUBLIC_APP_URL: z.string().default('http://localhost:3000'),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== 'production') return;

    for (const key of ['JWT_SECRET', 'AI_INTERNAL_TOKEN'] as const) {
      const secret = value[key].trim();
      if (secret.length < 32 || /^(change[-_ ]?me|dev[-_]|your[-_])/i.test(secret)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} produksi wajib minimal 32 karakter dan bukan nilai contoh/development`,
        });
      }
    }
  });

// A production-only rotation must not modify the secret shared with existing preview deployments.
const parsed = EnvSchema.safeParse({
  ...process.env,
  TELEGRAM_WEBHOOK_SECRET:
    process.env.TELEGRAM_WEBHOOK_SECRET_V2?.trim() || process.env.TELEGRAM_WEBHOOK_SECRET,
});

if (!parsed.success) {
  // Report field names only: validation diagnostics must never echo environment values.
  console.error('Environment tidak valid:', Object.keys(parsed.error.flatten().fieldErrors));
  throw new Error('Validasi environment gagal. Periksa apps/api/.env');
}

export const env = parsed.data;
