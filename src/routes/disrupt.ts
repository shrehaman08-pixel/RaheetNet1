import { Router } from 'express';
import { runCoordinatorDisruption } from '../agents/coordinator';
import { requireCoordinator, type AuthenticatedRequest } from '../middleware/security';
import type { AppConfig } from '../services/config';
import { invalidateRoutesCache } from '../services/routesApi';
import type { DataStore } from '../services/store';
import { invalidateWeatherCache } from '../services/weatherApi';
import { disruptBodySchema } from '../types/validation';

export function createDisruptRouter(
  store: DataStore,
  config: AppConfig,
  fetchImpl?: typeof fetch,
): Router {
  const router = Router();
  const coordinatorGuard = requireCoordinator(config);

  router.post('/disrupt', coordinatorGuard, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = disruptBodySchema.parse(req.body);
      const result = await runCoordinatorDisruption(
        {
          type: body.type,
          targetId: body.targetId,
          reason: body.reason,
          coordinatorId: req.coordinator!.username,
        },
        { store, config, fetchImpl },
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/demo/reset', coordinatorGuard, async (_req, res, next) => {
    try {
      await store.resetDemoData();
      invalidateRoutesCache();
      invalidateWeatherCache();
      res.json({ reset: true, message: 'Cyclone Vayu-26 demo state restored.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
