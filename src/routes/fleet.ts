import { Router } from 'express';
import type { DataStore } from '../services/store';
import { paginationQuerySchema } from '../types/validation';

export function createFleetRouter(store: DataStore): Router {
  const router = Router();

  router.get('/fleet', async (req, res, next) => {
    try {
      const query = paginationQuerySchema.parse(req.query);
      const result = await store.listVehicles(query.page, query.limit);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
