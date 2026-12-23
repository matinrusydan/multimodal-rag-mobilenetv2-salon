import type { RequestHandler } from 'express';
import { TESTING_ROLE, testingService } from '../services/TestingService';
import { HttpError } from '../utils/problemDetails';

/**
 * Checks the role itself, not a permission: wildcard permissions and super admins do not pass.
 * Does not depend on SECURITY_ENFORCE_ENABLED.
 */
export const testingOnly: RequestHandler = async (req, _res, next) => {
  try {
    if (!req.auth?.roles.includes(TESTING_ROLE)) {
      throw new HttpError(403, 'Endpoint ini hanya untuk role Testing');
    }
    if (!(await testingService.mode()).enabled) {
      throw new HttpError(404, 'Mode testing tidak aktif');
    }
    next();
  } catch (error) {
    next(error);
  }
};
