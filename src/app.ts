import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  createRateLimiter,
  safeErrorHandler,
  securityHeadersMiddleware,
} from './middleware/security';
import { createAuthRouter } from './routes/auth';
import { createConfigRouter } from './routes/config';
import { createDisruptRouter } from './routes/disrupt';
import { createFleetRouter } from './routes/fleet';
import { createHazardsRouter } from './routes/hazards';
import { createInventoryRouter } from './routes/inventory';
import { createNegotiationRouter } from './routes/negotiation';
import { createOrdersRouter } from './routes/orders';
import { createSosRouter } from './routes/sos';
import { loadConfig, type AppConfig } from './services/config';
import { FirestoreStore } from './services/firestoreStore';
import { MemoryStore } from './services/memoryStore';
import type { DataStore } from './services/store';

export interface CreateAppOptions {
  config?: AppConfig;
  store?: DataStore;
  fetchImpl?: typeof fetch;
  staticUiDir?: string;
  serveStaticUi?: boolean;
}

export function createStoreFromConfig(config: AppConfig): DataStore {
  if (config.useFirestore) {
    return new FirestoreStore(config.firestoreProjectId, config.firestoreDatabaseId);
  }
  return new MemoryStore();
}

/** Builds and configures the RahatNet Express application with security middleware and routes. */
export function createApp(options: CreateAppOptions = {}): {
  app: Express;
  store: DataStore;
  config: AppConfig;
} {
  const config = options.config ?? loadConfig();
  const store = options.store ?? createStoreFromConfig(config);
  const fetchImpl = options.fetchImpl;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(securityHeadersMiddleware(config));
  const readLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxRead,
    keyPrefix: 'read',
  });
  const writeLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxWrite,
    keyPrefix: 'write',
  });

  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      readLimiter(req, res, next);
      return;
    }
    writeLimiter(req, res, next);
  });

  app.use(express.json({ limit: '32kb' }));

  app.use('/api', createConfigRouter(config, store));
  app.use('/api/auth', createAuthRouter(config));
  app.use('/api', createSosRouter(store, config, fetchImpl));
  app.use('/api', createOrdersRouter(store, config, fetchImpl));
  app.use('/api', createDisruptRouter(store, config, fetchImpl));
  app.use('/api', createInventoryRouter(store));
  app.use('/api', createFleetRouter(store));
  app.use('/api', createHazardsRouter(store));
  app.use('/api', createNegotiationRouter(store));

  const serveStaticUi = options.serveStaticUi ?? true;
  const uiDir = options.staticUiDir ?? path.resolve(process.cwd(), 'dist', 'ui');
  if (serveStaticUi && fs.existsSync(uiDir)) {
    app.use(express.static(uiDir));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(uiDir, 'index.html'));
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'API endpoint not found.' },
    });
  });

  app.use(safeErrorHandler);

  return { app, store, config };
}
