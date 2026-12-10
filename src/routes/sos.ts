import { Router } from 'express';
import { runCoordinatorSos } from '../agents/coordinator';
import type { AppConfig } from '../services/config';
import type { DataStore } from '../services/store';
import { paginationQuerySchema, sosRequestBodySchema } from '../types/validation';

export function createSosRouter(
  store: DataStore,
  config: AppConfig,
  fetchImpl?: typeof fetch,
): Router {
  const router = Router();

  router.post('/sos', async (req, res, next) => {
    try {
      const body = sosRequestBodySchema.parse(req.body);
      const result = await runCoordinatorSos(
        {
          rawText: body.rawText,
          waitingMinutes: body.waitingMinutes,
        },
        { store, config, fetchImpl },
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/requests', async (req, res, next) => {
    try {
      const query = paginationQuerySchema.parse(req.query);
      const page = await store.listRequests(query.page, query.limit);
      res.json(page);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
