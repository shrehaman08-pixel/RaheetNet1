import { fetchJsonWithRetry } from './httpClient';
import { logger } from './logger';

/**
 * Resolves runtime server secrets from Google Cloud Secret Manager when USE_SECRET_MANAGER=true
 * on Cloud Run / GCE, falling back cleanly to process.env for local development.
 */
interface MetadataTokenResponse {
  access_token: string;
}

interface SecretManagerAccessResponse {
  payload?: {
    data?: string;
  };
}

const SECRET_ENV_NAMES = [
  'GEMINI_API_KEY',
  'GOOGLE_MAPS_SERVER_KEY',
  'GOOGLE_MAPS_BROWSER_KEY',
  'COORDINATOR_AUTH_SECRET',
  'COORDINATOR_PASSCODE',
] as const;

async function getGcpAccessToken(): Promise<string | null> {
  try {
    const tokenRes = await fetchJsonWithRetry<MetadataTokenResponse>(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        timeoutMs: 1500,
        maxRetries: 0,
      },
    );
    return tokenRes.access_token || null;
  } catch {
    return null;
  }
}

export async function hydrateSecretsFromSecretManager(): Promise<{
  loaded: string[];
  usedSecretManager: boolean;
}> {
  if (process.env.USE_SECRET_MANAGER !== 'true') {
    return { loaded: [], usedSecretManager: false };
  }

  const projectId = (process.env.GCP_PROJECT_ID ?? process.env.FIRESTORE_PROJECT_ID ?? '').trim();
  if (!projectId) {
    logger.warn('USE_SECRET_MANAGER is true but GCP_PROJECT_ID is unset; using env vars');
    return { loaded: [], usedSecretManager: false };
  }

  const accessToken = await getGcpAccessToken();
  if (!accessToken) {
    logger.warn('GCP metadata token unavailable; falling back to environment variables');
    return { loaded: [], usedSecretManager: false };
  }

  const loaded: string[] = [];

  await Promise.all(
    SECRET_ENV_NAMES.map(async (secretName) => {
      if (process.env[secretName]) {
        return; // Respect explicitly mounted Cloud Run env/secret mounts
      }
      try {
        const url = `https://secretmanager.googleapis.com/v1/projects/${encodeURIComponent(
          projectId,
        )}/secrets/${encodeURIComponent(secretName)}/versions/latest:access`;
        const res = await fetchJsonWithRetry<SecretManagerAccessResponse>(url, {
          headers: { Authorization: `Bearer ${accessToken}` },
          timeoutMs: 2500,
          maxRetries: 1,
        });
        const base64Data = res.payload?.data;
        if (base64Data) {
          process.env[secretName] = Buffer.from(base64Data, 'base64').toString('utf8').trim();
          loaded.push(secretName);
        }
      } catch (err) {
        logger.warn(`Could not fetch secret ${secretName} from Secret Manager`, {
          error: err instanceof Error ? err.message : 'unknown',
        });
      }
    }),
  );

  return { loaded, usedSecretManager: true };
}
