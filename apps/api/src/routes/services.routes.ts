import { Router } from 'express';
import { changeCategory, listCategories } from '../services/CategoryService';
import { ok } from '../utils/response';
import {
  create,
  detail,
  list,
  listAdmin,
  remove,
  summary,
  update,
} from '../controllers/serviceController';
import { validate } from '../middleware/requestValidator';
import { requireAuth } from '../middleware/requireAuth';
import { securityEnforce } from '../middleware/securityEnforce';
import {
  createServiceSchema,
  serviceIdParamSchema,
  slugParamSchema,
  updateServiceSchema,
} from '../schemas/service.schema';

const router = Router();

// Publik
router.get('/', list);
router.get('/summary', summary);
router.get('/catalog/categories', async (_req, res) => {
  ok(res, await listCategories());
});

// Admin (RBAC)
router.get(
  '/admin/categories',
  requireAuth,
  securityEnforce('services.write'),
  async (_req, res) => {
    ok(res, await listCategories());
  },
);
router.post(
  '/admin/categories',
  requireAuth,
  securityEnforce('services.write'),
  async (req, res) => {
    ok(res, await changeCategory(req.body?.name), 201);
  },
);
router.put(
  '/admin/categories/:id',
  requireAuth,
  securityEnforce('services.write'),
  validate(serviceIdParamSchema),
  async (req, res) => {
    ok(res, await changeCategory(req.body?.name, Number(req.params.id)));
  },
);
router.delete(
  '/admin/categories/:id',
  requireAuth,
  securityEnforce('services.delete'),
  validate(serviceIdParamSchema),
  async (req, res) => {
    await changeCategory(null, Number(req.params.id), true);
    ok(res, { status: 'deleted' });
  },
);
router.get('/admin/all', requireAuth, securityEnforce('services.read'), listAdmin);
router.post(
  '/',
  requireAuth,
  securityEnforce('services.write'),
  validate(createServiceSchema),
  create,
);
router.put(
  '/id/:id',
  requireAuth,
  securityEnforce('services.write'),
  validate(serviceIdParamSchema),
  validate(updateServiceSchema),
  update,
);
router.delete(
  '/id/:id',
  requireAuth,
  securityEnforce('services.delete'),
  validate(serviceIdParamSchema),
  remove,
);

// Detail by slug (letakkan paling bawah agar tidak menutupi /summary, /admin/all)
router.get('/:slug', validate({ params: slugParamSchema }), detail);

export default router;
