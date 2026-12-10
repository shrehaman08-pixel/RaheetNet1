/** Runtime configuration loader reading environment variables safely. */

export interface AppConfig {
  nodeEnv: string;
  port: number;
  demoMode: boolean;
  geminiApiKey: string;
  geminiModel: string;
  googleMapsBrowserKey: string;
  googleMapsServerKey: string;
  useFirestore: boolean;
  firestoreProjectId: string;
  firestoreDatabaseId: string;
  useSecretManager: boolean;
  gcpProjectId: string;
  coordinatorAuthSecret: string;
  coordinatorUsername: string;
  coordinatorPasscode: string;
  allowedOrigin: string;
  rateLimitWindowMs: number;
  rateLimitMaxRead: number;
  rateLimitMaxWrite: number;
}

export function loadConfig(): AppConfig {
  const geminiApiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const googleMapsServerKey = (process.env.GOOGLE_MAPS_SERVER_KEY ?? '').trim();
  const explicitDemo = process.env.DEMO_MODE?.trim().toLowerCase();

  // Default to Demo Mode when explicit DEMO_MODE=true or external API keys are absent
  const demoMode =
    explicitDemo === 'true' ||
    (explicitDemo !== 'false' && (!geminiApiKey || !googleMapsServerKey));

  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? '8080') || 8080,
    demoMode,
    geminiApiKey,
    geminiModel: (process.env.GEMINI_MODEL ?? 'gemini-2.5-flash').trim() || 'gemini-2.5-flash',
    googleMapsBrowserKey: (process.env.GOOGLE_MAPS_BROWSER_KEY ?? '').trim(),
    googleMapsServerKey,
    useFirestore: process.env.USE_FIRESTORE === 'true',
    firestoreProjectId: (process.env.FIRESTORE_PROJECT_ID ?? '').trim(),
    firestoreDatabaseId: (process.env.FIRESTORE_DATABASE_ID ?? '(default)').trim(),
    useSecretManager: process.env.USE_SECRET_MANAGER === 'true',
    gcpProjectId: (process.env.GCP_PROJECT_ID ?? '').trim(),
    coordinatorAuthSecret:
      process.env.COORDINATOR_AUTH_SECRET ?? 'rahatnet-dev-secret-change-in-production-32ch',
    coordinatorUsername: process.env.COORDINATOR_USERNAME ?? 'coordinator',
    coordinatorPasscode: process.env.COORDINATOR_PASSCODE ?? 'rahat-demo-2026',
    allowedOrigin: process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173',
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? '60000') || 60000,
    rateLimitMaxRead: Number(process.env.RATE_LIMIT_MAX_READ ?? '120') || 120,
    rateLimitMaxWrite: Number(process.env.RATE_LIMIT_MAX_WRITE ?? '25') || 25,
  };
}
