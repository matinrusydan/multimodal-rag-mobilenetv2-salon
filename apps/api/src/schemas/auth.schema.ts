import {
  ChangePasswordRequestSchema,
  LoginRequestSchema,
  RegisterRequestSchema,
  UpdateProfileRequestSchema,
} from '@rag-salon/shared-types';

export const registerSchema = { body: RegisterRequestSchema };
export const loginSchema = { body: LoginRequestSchema };
export const changePasswordSchema = { body: ChangePasswordRequestSchema };
export const updateProfileSchema = { body: UpdateProfileRequestSchema };
