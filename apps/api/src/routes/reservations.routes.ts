import { Router } from 'express';
import { guestAccessLimiter, guestCreateLimiter } from '../config/rateLimit';
import {
  cancel,
  create,
  createGuest,
  detail,
  list,
  stats,
  track,
  updateStatus,
} from '../controllers/reservationController';
import { requireAuthOrInternal } from '../middleware/internalAuth';
import { validate } from '../middleware/requestValidator';
import { requireAuth } from '../middleware/requireAuth';
import { securityEnforce } from '../middleware/securityEnforce';
import {
  createGuestReservationSchema,
  createReservationSchema,
  reservationAccessSchema,
  reservationCodeSchema,
} from '../schemas/reservation.schema';

const router = Router();

router.post(
  '/',
  requireAuth,
  securityEnforce('reservations.create'),
  validate(createReservationSchema),
  create,
);
// Guests: no account. The random access code is the only key to the reservation.
router.post('/guest', guestCreateLimiter, validate(createGuestReservationSchema), createGuest);
router.post('/track', guestAccessLimiter, validate(reservationAccessSchema), track);
router.get('/', requireAuth, securityEnforce('reservations.read', { own: true }), list);
// Stats: admin ber-JWT ATAU brain engine (X-Internal-Token).
router.get(
  '/stats',
  requireAuthOrInternal,
  securityEnforce('reservations.read', { own: true }),
  stats,
);
router.get(
  '/:code',
  requireAuth,
  securityEnforce('reservations.read', { own: true }),
  validate(reservationCodeSchema),
  detail,
);
router.put(
  '/:code/cancel',
  requireAuth,
  securityEnforce('reservations.write'),
  validate(reservationCodeSchema),
  cancel,
);
router.put(
  '/:code/status',
  requireAuth,
  securityEnforce('reservations.write'),
  validate(reservationCodeSchema),
  updateStatus,
);

export default router;
