import { Router, type NextFunction, type Response } from 'express';
import {
  advanceOrderDeliveryStatus,
  approveOrRejectOrder,
  OrderStateConflictError,
} from '../agents/coordinator';
import { requireCoordinator, type AuthenticatedRequest } from '../middleware/security';
import type { AppConfig } from '../services/config';
import type { DataStore } from '../services/store';
import {
  idParamSchema,
  orderDecisionBodySchema,
  orderStatusUpdateSchema,
  paginationQuerySchema,
} from '../types/validation';

function handleOrderError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof OrderStateConflictError) {
    res.status(409).json({ error: { code: 'CONFLICT', message: err.message } });
    return;
  }
  next(err);
}

export function createOrdersRouter(
  store: DataStore,
  config: AppConfig,
  fetchImpl?: typeof fetch,
): Router {
  const router = Router();
  const coordinatorGuard = requireCoordinator(config);

  router.get('/orders', async (req, res, next) => {
    try {
      const query = paginationQuerySchema.parse(req.query);
      const result = await store.listOrders(query.page, query.limit);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/orders/:id/approve',
    coordinatorGuard,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const body = orderDecisionBodySchema.parse(req.body ?? {});
        const order = await approveOrRejectOrder(
          id,
          'approve',
          req.coordinator!.username,
          body.note,
          { store, config, fetchImpl },
        );
        if (!order) {
          res
            .status(404)
            .json({ error: { code: 'NOT_FOUND', message: 'Delivery order not found.' } });
          return;
        }
        res.json({ order });
      } catch (err) {
        handleOrderError(err, res, next);
      }
    },
  );

  router.post(
    '/orders/:id/reject',
    coordinatorGuard,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const body = orderDecisionBodySchema.parse(req.body ?? {});
        const order = await approveOrRejectOrder(
          id,
          'reject',
          req.coordinator!.username,
          body.note,
          { store, config, fetchImpl },
        );
        if (!order) {
          res
            .status(404)
            .json({ error: { code: 'NOT_FOUND', message: 'Delivery order not found.' } });
          return;
        }
        res.json({ order });
      } catch (err) {
        handleOrderError(err, res, next);
      }
    },
  );

  router.post(
    '/orders/:id/status',
    coordinatorGuard,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const body = orderStatusUpdateSchema.parse(req.body);
        const order = await advanceOrderDeliveryStatus(id, body.status, req.coordinator!.username, {
          store,
          config,
          fetchImpl,
        });
        if (!order) {
          res
            .status(404)
            .json({ error: { code: 'NOT_FOUND', message: 'Delivery order not found.' } });
          return;
        }
        res.json({ order });
      } catch (err) {
        handleOrderError(err, res, next);
      }
    },
  );

  return router;
}
