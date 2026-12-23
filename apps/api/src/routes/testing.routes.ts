import { Router } from 'express';
import { approvePayment, finish, mode } from '../controllers/testingController';
import { requireAuth } from '../middleware/requireAuth';
import { testingOnly } from '../middleware/testingOnly';

const router = Router();

router.use(requireAuth, testingOnly);
router.get('/status', mode);
router.post('/reservations/:code/approve', approvePayment);
router.post('/finish', finish);

export default router;
