import type { Request, Response } from 'express';
import { paymentService } from '../services/PaymentService';
import { reservationService } from '../services/ReservationService';
import { pagedOrArray } from '../utils/pagination';
import { ok } from '../utils/response';

export async function create(req: Request, res: Response): Promise<void> {
  const reservation = await reservationService.create(req.auth.userId, req.body);
  ok(res, reservation, 201);
}

export async function createGuest(req: Request, res: Response): Promise<void> {
  ok(res, await reservationService.createGuest(req.body), 201);
}

/** Body, not URL: the code must not end up in access logs or browser history. */
export async function track(req: Request, res: Response): Promise<void> {
  const accessCode = String(req.body.accessCode);
  const reservation = await reservationService.byAccessCode(accessCode);
  const payment = await paymentService.statusByAccessCode(accessCode);
  res.set('Cache-Control', 'no-store');
  ok(res, { reservation, payment });
}

export async function list(req: Request, res: Response): Promise<void> {
  const all = await reservationService.list(req.auth, { mine: req.query.mine === '1' });
  ok(res, pagedOrArray(req, all));
}

export async function detail(req: Request, res: Response): Promise<void> {
  const { code } = req.params;
  ok(res, await reservationService.byCode(req.auth, String(code)));
}

export async function cancel(req: Request, res: Response): Promise<void> {
  const { code } = req.params;
  ok(res, await reservationService.cancel(req.auth, String(code)));
}

export async function stats(req: Request, res: Response): Promise<void> {
  const days = Number(req.query.days ?? 7) || 7;
  ok(res, await reservationService.stats(days));
}

export async function updateStatus(req: Request, res: Response): Promise<void> {
  const { code } = req.params;
  ok(res, await reservationService.updateStatus(String(code), String(req.body.status)));
}
