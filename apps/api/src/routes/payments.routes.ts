import { Router } from 'express';
import { z } from 'zod';
import { guestAccessLimiter } from '../config/rateLimit';
import { paymentRepository } from '../repositories/PaymentRepository';
import {
  merchantInfo,
  previewMerchant,
  previewSchema,
  saveMerchant,
  saveSchema,
} from '../services/QrisConfig';
import { ok } from '../utils/response';
import {
  confirm,
  confirmGuest,
  createQris,
  createQrisGuest,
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
import { reservationAccessSchema } from '../schemas/reservation.schema';

const router = Router();
router.get(
  '/admin/dashboard',
  requireAuth,
  securityEnforce('payments.read'),
  securityEnforce('reservations.read'),
  validate({
    query: z.object({ end: z.string().date(), days: z.coerce.number().int().min(1).max(31) }),
  }),
  async (req, res) => {
    ok(res, await paymentRepository.dashboard(String(req.query.end), Number(req.query.days)));
  },
);
const manage = [requireAuth, securityEnforce('payments.manage')];
router.get('/admin/qris-config', ...manage, async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  ok(res, await merchantInfo());
});
router.put('/admin/qris-config', ...manage, validate({ body: saveSchema }), async (req, res) => {
  ok(res, await saveMerchant(req.body));
});
router.post(
  '/admin/qris-preview',
  ...manage,
  validate({ body: previewSchema }),
  async (req, res) => {
    ok(res, await previewMerchant(req.body));
  },
);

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
router.post('/guest/qris', guestAccessLimiter, validate(reservationAccessSchema), createQrisGuest);
router.post('/guest/confirm', guestAccessLimiter, validate(reservationAccessSchema), confirmGuest);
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
// Customers hold payments.read for their own bills, so salon revenue also needs reservations.read.
router.get(
  '/summary',
  requireAuthOrInternal,
  securityEnforce('payments.read'),
  securityEnforce('reservations.read'),
  summary,
);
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
