import { Router } from 'express';
import type { DataStore } from '../services/store';
import { paginationQuerySchema } from '../types/validation';

export function createInventoryRouter(store: DataStore): Router {
  const router = Router();

  router.get('/inventory', async (req, res, next) => {
    try {
      const query = paginationQuerySchema.parse(req.query);
      const result = await store.listWarehouses(query.page, query.limit);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
