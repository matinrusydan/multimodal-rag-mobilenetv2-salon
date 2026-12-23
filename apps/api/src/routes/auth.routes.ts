import { Router } from 'express';
import { accountLimiter, loginLimiter, registerLimiter } from '../config/rateLimit';
import {
  changePassword,
  login,
  logout,
  register,
  session,
  updateProfile,
} from '../controllers/authController';
import { validate } from '../middleware/requestValidator';
import { requireAuth } from '../middleware/requireAuth';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../schemas/auth.schema';

const router = Router();

router.post('/register', registerLimiter, validate(registerSchema), register);
router.post('/login', loginLimiter, validate(loginSchema), login);
router.post('/logout', requireAuth, logout);
router.get('/session', requireAuth, session);
router.put('/profile', requireAuth, accountLimiter, validate(updateProfileSchema), updateProfile);
router.put(
  '/password',
  requireAuth,
  accountLimiter,
  validate(changePasswordSchema),
  changePassword,
);

export default router;
