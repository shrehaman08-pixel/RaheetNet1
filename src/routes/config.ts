import { Router } from 'express';
import type { AppConfig } from '../services/config';
import { DEMO_CORRIDORS, DEMO_SOS_PRESETS } from '../services/demoSeed';
import type { DataStore } from '../services/store';

export function createConfigRouter(config: AppConfig, store: DataStore): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      demoMode: config.demoMode,
      storeBackend: store.backendName,
      geminiModel: config.geminiModel,
      hasGeminiKey: Boolean(config.geminiApiKey),
      hasMapsBrowserKey: Boolean(config.googleMapsBrowserKey),
      hasMapsServerKey: Boolean(config.googleMapsServerKey),
      timestamp: new Date().toISOString(),
    });
  });

  /** Public client config: NEVER returns server keys or secrets. */
  router.get('/config', (_req, res) => {
    res.json({
      demoMode: config.demoMode,
      storeBackend: store.backendName,
      mapsBrowserKey: config.googleMapsBrowserKey,
      geminiModel: config.geminiModel,
      demoPresets: DEMO_SOS_PRESETS,
      corridors: DEMO_CORRIDORS.map((c) => ({
        id: c.id,
        name: c.name,
        fromLocation: c.fromLocation,
        toLocation: c.toLocation,
      })),
    });
  });

  return router;
}
