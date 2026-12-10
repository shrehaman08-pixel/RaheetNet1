import { createApp } from './app';
import { loadConfig } from './services/config';
import { logger } from './services/logger';
import { hydrateSecretsFromSecretManager } from './services/secrets';

async function bootstrap(): Promise<void> {
  const secretResult = await hydrateSecretsFromSecretManager();
  const config = loadConfig();
  const { app, store } = createApp({ config });

  await store.ensureSeeded();

  app.listen(config.port, () => {
    logger.info('RahatNet server started', {
      port: config.port,
      demoMode: config.demoMode,
      storeBackend: store.backendName,
      geminiModel: config.geminiModel,
      secretManagerUsed: secretResult.usedSecretManager,
      loadedSecretsCount: secretResult.loaded.length,
    });
  });
}

bootstrap().catch((err) => {
  logger.error('Fatal server startup error', {
    error: err instanceof Error ? err.message : 'unknown',
  });
  process.exit(1);
});
