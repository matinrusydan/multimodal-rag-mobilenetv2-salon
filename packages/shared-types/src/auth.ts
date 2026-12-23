import { z } from 'zod';

import { PhoneSchema } from './phone';

// Stored in lower case, so "Rani" and "rani" cannot become two accounts.
const EmailSchema = z.string().trim().toLowerCase().email('Email tidak valid').max(150);
const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[\w.-]{3,30}$/, 'Username 3-30 karakter: huruf, angka, titik, atau garis');
const NewPasswordSchema = z
  .string()
  .min(8, 'Password minimal 8 karakter')
  .max(128, 'Password maksimal 128 karakter');

export const RegisterRequestSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi'),
  username: UsernameSchema.optional(),
  email: EmailSchema,
  password: NewPasswordSchema,
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const UpdateProfileRequestSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 huruf').max(100, 'Nama maksimal 100 huruf'),
  /** Only accepted while the account has no username yet. */
  username: UsernameSchema.optional(),
  email: EmailSchema,
  phone: PhoneSchema.nullable(),
  /** Required when the email changes. */
  currentPassword: z.string().optional(),
});
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
  newPassword: NewPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** Sign in with an email or a username, never with the display name: names are not unique. */
export const LoginRequestSchema = z
  .object({
    email: z.string().trim().email('Email tidak valid').optional(),
    username: z.string().trim().min(1, 'Username wajib diisi').max(100).optional(),
    password: z.string().min(1, 'Password wajib diisi'),
  })
  .refine(({ email, username }) => (email === undefined) !== (username === undefined), {
    message: 'Isi email atau username',
    path: ['email'],
  });
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RoleSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  code: z.string(),
  parentId: z.number().nullable(),
  type: z.number().default(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Role = z.infer<typeof RoleSchema>;

export const UserSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  username: z.string().nullable().optional(),
  email: z.string().email(),
  phone: z.string().nullable().optional(),
  type: z.number(),
  roles: z.array(RoleSchema).default([]),
  permissions: z.array(z.string()).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

export const LoginResponseSchema = z.object({
  token: z.string(),
  user: UserSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const SessionResponseSchema = UserSchema;
export type SessionResponse = z.infer<typeof SessionResponseSchema>;
