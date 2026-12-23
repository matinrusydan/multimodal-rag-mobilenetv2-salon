import type {
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  User,
} from '@rag-salon/shared-types';
import argon2 from 'argon2';
import { signToken } from '../config/jwt';
import { roleRepository } from '../repositories/RoleRepository';
import { type UserRow, userRepository } from '../repositories/UserRepository';
import { HttpError } from '../utils/problemDetails';
import { permissionCache } from './PermissionCache';

export interface AuthResult {
  token: string;
  user: User;
}

export function toPublicUser(row: UserRow, roles: string[], permissions: string[]): User {
  return {
    id: row.id,
    name: row.name,
    username: row.username ?? null,
    email: row.email,
    phone: row.phone ?? null,
    type: row.type,
    roles: roles.map((code) => ({
      id: 0,
      name: code,
      code,
      parentId: null,
      type: 1,
      createdAt: '',
      updatedAt: '',
    })),
    permissions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The database has the last word when two people pick the same name at the same moment. */
async function rejectDuplicates<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const { code, constraint } = error as { code?: string; constraint?: string };
    if (code !== '23505') throw error;
    throw new HttpError(
      409,
      constraint?.includes('username') ? 'Username sudah dipakai' : 'Email sudah terdaftar',
    );
  }
}

export class AuthService {
  async register(input: RegisterRequest): Promise<AuthResult> {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw new HttpError(409, 'Email sudah terdaftar');
    }
    if (input.username && (await userRepository.findByUsername(input.username))) {
      throw new HttpError(409, 'Username sudah dipakai');
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const user = await rejectDuplicates(
      userRepository.create({
        name: input.name,
        username: input.username ?? null,
        email: input.email,
        password_hash: passwordHash,
        type: 1,
      }),
    );

    const customerRole = await roleRepository.findByCode('CUSTOMER');
    if (customerRole) {
      await userRepository.assignRoles(user.id, [customerRole.id]);
    }

    const roles = await userRepository.findRoles(user.id);
    const permissions = await userRepository.findPermissions(user.id);
    permissionCache.set(user.id, permissions);

    return {
      token: signToken({
        userId: user.id,
        name: user.name,
        email: user.email,
        type: user.type,
        passwordHash: user.password_hash,
      }),
      user: toPublicUser(
        user,
        roles.map((r) => r.code),
        permissions,
      ),
    };
  }

  async login(input: LoginRequest): Promise<AuthResult> {
    const user = input.username
      ? await userRepository.findByUsername(input.username)
      : await userRepository.findByEmail(input.email ?? '');
    const mismatch = `${input.username ? 'Username' : 'Email'} atau password salah`;
    if (!user || user.status !== 'active') {
      throw new HttpError(401, mismatch);
    }

    const valid = await argon2.verify(user.password_hash, input.password);
    if (!valid) {
      throw new HttpError(401, mismatch);
    }

    // Enforce masa berlaku akun (valid_from / valid_to).
    const today = new Date().toISOString().slice(0, 10);
    if (user.valid_from && today < String(user.valid_from).slice(0, 10)) {
      throw new HttpError(403, 'Akun belum aktif. Masa berlaku belum dimulai.');
    }
    if (user.valid_to && today > String(user.valid_to).slice(0, 10)) {
      throw new HttpError(403, 'Akun sudah kedaluwarsa. Hubungi administrator.');
    }

    await userRepository.touchLastLogin(user.id);

    const roles = await userRepository.findRoles(user.id);
    let permissions = permissionCache.get(user.id);
    if (!permissions) {
      permissions = await userRepository.findPermissions(user.id);
      permissionCache.set(user.id, permissions);
    }

    return {
      token: signToken({
        userId: user.id,
        name: user.name,
        email: user.email,
        type: user.type,
        passwordHash: user.password_hash,
      }),
      user: toPublicUser(
        user,
        roles.map((r) => r.code),
        permissions,
      ),
    };
  }

  async session(userId: number): Promise<User> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new HttpError(401, 'Akun tidak ditemukan');
    }
    const roles = await userRepository.findRoles(userId);
    let permissions = permissionCache.get(userId);
    if (!permissions) {
      permissions = await userRepository.findPermissions(userId);
      permissionCache.set(userId, permissions);
    }
    return toPublicUser(
      user,
      roles.map((r) => r.code),
      permissions,
    );
  }

  private async assertPassword(user: UserRow, password: string | undefined): Promise<void> {
    if (!password || !(await argon2.verify(user.password_hash, password))) {
      throw new HttpError(400, 'Password saat ini salah');
    }
  }

  async updateProfile(userId: number, input: UpdateProfileRequest): Promise<User> {
    const user = await userRepository.findById(userId);
    if (!user) throw new HttpError(401, 'Akun tidak ditemukan');

    if (input.username && input.username !== user.username) {
      if (user.username) throw new HttpError(400, 'Username tidak bisa diganti');
      if (await userRepository.findByUsername(input.username)) {
        throw new HttpError(409, 'Username sudah dipakai');
      }
    }
    const isNewEmail = input.email !== user.email.toLowerCase();
    if (isNewEmail) {
      // The email is the login, so a borrowed open session is not enough to take it over.
      await this.assertPassword(user, input.currentPassword);
      if (await userRepository.findByEmail(input.email)) {
        throw new HttpError(409, 'Email sudah terdaftar');
      }
    }

    // Only these fields: the body must never reach the role, type or status columns.
    await rejectDuplicates(
      userRepository.update(userId, {
        name: input.name,
        username: user.username ? undefined : input.username,
        email: isNewEmail ? input.email : undefined,
        phone: input.phone === (user.phone ?? null) ? undefined : input.phone,
      }),
    );
    return this.session(userId);
  }

  /** Signs out every other device; the caller gets a fresh token. */
  async changePassword(userId: number, input: ChangePasswordRequest): Promise<AuthResult> {
    const user = await userRepository.findById(userId);
    if (!user) throw new HttpError(401, 'Akun tidak ditemukan');
    await this.assertPassword(user, input.currentPassword);
    if (input.newPassword === input.currentPassword) {
      throw new HttpError(400, 'Password baru harus berbeda');
    }
    const passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });
    await userRepository.update(userId, { password_hash: passwordHash });
    return {
      token: signToken({
        userId,
        name: user.name,
        email: user.email,
        type: user.type,
        passwordHash,
      }),
      user: await this.session(userId),
    };
  }

  logout(): { status: string } {
    return { status: 'logged_out' };
  }
}

export const authService = new AuthService();
