import { Router } from 'express';
import {
  confirm,
  createQris,
  detailAdmin,
  listAdmin,
  qrisWebhookNotification,
  rejectAdmin,
  simulate,
  status,
  summary,
  verifyAdmin,
} from '../controllers/paymentController';
import { requireAuthOrInternal } from '../middleware/internalAuth';
import { validate } from '../middleware/requestValidator';
import { requireAuth } from '../middleware/requireAuth';
import { securityEnforce } from '../middleware/securityEnforce';
import {
  adminPaymentParamsSchema,
  adminPaymentsQuerySchema,
  confirmPaymentSchema,
  createQrisSchema,
  paymentIdSchema,
  rejectPaymentSchema,
  simulateSchema,
} from '../schemas/payment.schema';

const router = Router();

router.post(
  '/qris',
  requireAuth,
  securityEnforce('payments.write'),
  validate(createQrisSchema),
  createQris,
);
router.post(
  '/confirm',
  requireAuth,
  securityEnforce('payments.write'),
  validate(confirmPaymentSchema),
  confirm,
);
router.post('/webhook/qris-notification', qrisWebhookNotification);
router.post(
  '/simulate',
  requireAuth,
  securityEnforce('payments.write'),
  validate(simulateSchema),
  simulate,
);
router.get(
  '/',
  requireAuth,
  securityEnforce('payments.read'),
  validate(adminPaymentsQuerySchema),
  listAdmin,
);
// Summary: bisa diakses admin ber-JWT (Bearer) ATAU brain engine (X-Internal-Token).
router.get('/summary', requireAuthOrInternal, securityEnforce('payments.read'), summary);
router.get(
  '/admin/:id',
  requireAuth,
  securityEnforce('payments.read'),
  validate(adminPaymentParamsSchema),
  detailAdmin,
);
router.post(
  '/admin/:id/verify',
  requireAuth,
  securityEnforce('payments.write'),
  validate(adminPaymentParamsSchema),
  verifyAdmin,
);
router.post(
  '/admin/:id/reject',
  requireAuth,
  securityEnforce('payments.write'),
  validate(rejectPaymentSchema),
  rejectAdmin,
);
router.get(
  '/:id',
  requireAuth,
  securityEnforce('payments.read'),
  validate(paymentIdSchema),
  status,
);

export default router;
