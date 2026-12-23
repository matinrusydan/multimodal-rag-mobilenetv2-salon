import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from './env';

interface JwtPayload {
  userId: number;
  name: string;
  email: string;
  type: number;
  passwordHash: string;
}

/** Changes with every new password, so older tokens stop working. */
export function passwordStamp(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(
    {
      sub: String(payload.userId),
      name: payload.name,
      email: payload.email,
      type: payload.type,
      pwd: passwordStamp(payload.passwordHash),
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
  );
}

export function verifyToken(token: string): { userId: number; pwd?: string } {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  const sub = typeof decoded === 'object' ? decoded.sub : undefined;
  const userId = Number(sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new Error('Token tidak valid');
  }
  const pwd = typeof decoded === 'object' ? decoded.pwd : undefined;
  return { userId, pwd: typeof pwd === 'string' ? pwd : undefined };
}
