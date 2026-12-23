import { Router } from 'express';
import {
  geminiKey,
  internalGet,
  listAdmin,
  publicSettings,
  testOpenAICompatible,
  update,
} from '../controllers/settingsController';
import { mode, setMode } from '../controllers/testingController';
import { internalAuth } from '../middleware/internalAuth';
import { requireAuth } from '../middleware/requireAuth';
import { securityEnforce } from '../middleware/securityEnforce';

const router = Router();

// Publik: settings untuk landing.
router.get('/public', publicSettings);
// Internal: ambil gemini key mentah untuk apps/ai.
router.get('/gemini-key', internalAuth, geminiKey);
// Internal: nilai mentah setting apapun (apps/ai).
router.get('/internal/:key', internalAuth, internalGet);
// Admin.
router.get('/', requireAuth, securityEnforce('settings.read'), listAdmin);
router.put('/', requireAuth, securityEnforce('settings.write'), update);
// Opens or closes /api/testing. The endpoints themselves accept only the Testing role.
router.get('/testing-mode', requireAuth, securityEnforce('settings.write'), mode);
router.put('/testing-mode', requireAuth, securityEnforce('settings.write'), setMode);
router.post(
  '/openai-compatible/test',
  requireAuth,
  securityEnforce('settings.write'),
  testOpenAICompatible,
);

export default router;
