import type { Request, Response } from 'express';
import { testingService } from '../services/TestingService';
import { HttpError } from '../utils/problemDetails';
import { ok } from '../utils/response';

function userId(req: Request): number {
  if (!req.auth) throw new HttpError(401, 'Silakan masuk terlebih dahulu');
  return req.auth.userId;
}

export async function mode(_req: Request, res: Response): Promise<void> {
  ok(res, await testingService.mode());
}

export async function setMode(req: Request, res: Response): Promise<void> {
  ok(res, await testingService.setMode(req.body?.enabled === true));
}

export async function approvePayment(req: Request, res: Response): Promise<void> {
  ok(res, await testingService.approvePayment(userId(req), String(req.params.code)));
}

export async function finish(req: Request, res: Response): Promise<void> {
  ok(res, await testingService.finish(userId(req)));
}
