import { Router } from 'express';
import { handleTelegramWebhook, telegramWebhookStatus } from '../controllers/telegramController';

const router = Router();

router.get('/webhook', telegramWebhookStatus);
router.post('/webhook', handleTelegramWebhook);

export default router;
