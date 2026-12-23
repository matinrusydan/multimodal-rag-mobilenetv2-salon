import { randomInt } from 'node:crypto';

// No 0/O, 1/I/L, 2/Z, 5/S, B or U: easy to read aloud and retype.
const ALPHABET = '346789ACDEFGHJKMNPQRTVWXY';

const format = (body: string) => `TS-${body.slice(0, 4)}-${body.slice(4)}`;

/** Random, non-sequential code that lets a guest open their own reservation. */
export function generateAccessCode(): string {
  return format(Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''));
}

/** Accepts lower case, missing dashes and a missing prefix. Returns null when it cannot match. */
export function normalizeAccessCode(raw: string): string | null {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = clean.length === 10 && clean.startsWith('TS') ? clean.slice(2) : clean;
  return body.length === 8 ? format(body) : null;
}
