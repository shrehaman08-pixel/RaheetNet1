import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from '../src/app';
import { loadConfig } from '../src/services/config';

let readyPromise: Promise<Express> | null = null;

async function getInitializedApp(): Promise<Express> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const config = loadConfig();
      const { app, store } = createApp({ config, serveStaticUi: false });
      await store.ensureSeeded();
      return app;
    })();
  }
  return readyPromise;
}

/** Vercel Serverless Function entrypoint routing /api/* requests to RahatNet Express. */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getInitializedApp();
  await new Promise<void>((resolve, reject) => {
    res.on('finish', resolve);
    res.on('close', resolve);
    res.on('error', reject);
    app(req, res);
  });
}
