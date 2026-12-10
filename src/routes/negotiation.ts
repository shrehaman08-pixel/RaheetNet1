import { Router } from 'express';
import type { DataStore } from '../services/store';
import { paginationQuerySchema } from '../types/validation';

export function createNegotiationRouter(store: DataStore): Router {
  const router = Router();

  router.get('/negotiations', async (req, res, next) => {
    try {
      const query = paginationQuerySchema.parse(req.query);
      const rawOrderId =
        typeof req.query.orderId === 'string' ? req.query.orderId.trim() : undefined;
      const safeOrderId =
        rawOrderId && /^[a-zA-Z0-9_-]{2,80}$/.test(rawOrderId) ? rawOrderId : undefined;
      const result = await store.listNegotiationLogs(query.page, query.limit, safeOrderId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
