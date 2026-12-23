import type { Request, Response } from 'express';
import { paymentService } from '../services/PaymentService';
import { ok } from '../utils/response';

export async function simulate(req: Request, res: Response): Promise<void> {
  const result = await paymentService.simulate(req.auth, req.body);
  ok(res, result);
}

export async function createQris(req: Request, res: Response): Promise<void> {
  const result = await paymentService.createOrGetQrisPayment(
    req.auth,
    String(req.body.reservationId),
  );
  ok(res, result);
}

export async function confirm(req: Request, res: Response): Promise<void> {
  const result = await paymentService.confirmByCustomer(req.auth, String(req.body.reservationId));
  ok(res, result);
}

export async function createQrisGuest(req: Request, res: Response): Promise<void> {
  ok(res, await paymentService.createOrGetQrisByAccessCode(String(req.body.accessCode)));
}

export async function confirmGuest(req: Request, res: Response): Promise<void> {
  ok(res, await paymentService.confirmByAccessCode(String(req.body.accessCode)));
}

export async function verifyAdmin(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const result = await paymentService.verifyByAdmin(req.auth, id);
  ok(res, result);
}

export async function rejectAdmin(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
  const result = await paymentService.rejectByAdmin(req.auth, id, reason);
  ok(res, result);
}

export async function qrisWebhookNotification(req: Request, res: Response): Promise<void> {
  const secretHeader =
    req.header('x-webhook-secret') ??
    (typeof req.query.secret === 'string' ? req.query.secret : undefined);
  const contentType = req.header('content-type') ?? 'application/json';
  const rawBody =
    typeof req.body === 'string'
      ? req.body
      : req.body && typeof req.body === 'object'
        ? JSON.stringify(req.body)
        : '';

  const queryParams = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) {
    if (typeof v === 'string') queryParams.set(k, v);
  }

  const result = await paymentService.processQrisNotificationWebhook({
    secret: secretHeader,
    rawBody,
    contentType,
    queryParams,
  });
  ok(res, result);
}

export async function status(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  ok(res, await paymentService.status(req.auth, String(id)));
}

export async function summary(req: Request, res: Response): Promise<void> {
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  ok(res, await paymentService.summary(from, to));
}

export async function listAdmin(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1) || 1;
  const pageSize = req.query.pageSize ? Number(req.query.pageSize) : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;
  const statusVal = typeof req.query.status === 'string' ? req.query.status : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;

  const result = await paymentService.listAdmin(req.auth, {
    page,
    pageSize,
    limit,
    status: statusVal,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
    search,
  });
  ok(res, result);
}

export async function detailAdmin(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const result = await paymentService.detailAdmin(req.auth, id);
  ok(res, result);
}
