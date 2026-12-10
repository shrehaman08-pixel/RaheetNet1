import { Router } from 'express';
import {
  issueSessionToken,
  SESSION_COOKIE_NAME,
  verifyCoordinatorCredentials,
} from '../services/auth';
import type { AppConfig } from '../services/config';
import { extractCoordinatorSession } from '../middleware/security';
import { coordinatorLoginSchema } from '../types/validation';

export function createAuthRouter(config: AppConfig): Router {
  const router = Router();

  router.get('/session', (req, res) => {
    const session = extractCoordinatorSession(req, config);
    res.json({
      authenticated: Boolean(session),
      username: session?.username ?? null,
    });
  });

  router.post('/login', (req, res, next) => {
    try {
      const parsed = coordinatorLoginSchema.parse(req.body);
      const valid = verifyCoordinatorCredentials(parsed.username, parsed.passcode, config);
      if (!valid) {
        res.status(401).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid coordinator username or passcode.',
          },
        });
        return;
      }

      const token = issueSessionToken(parsed.username, config.coordinatorAuthSecret);
      res.cookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.nodeEnv === 'production',
        path: '/',
        maxAge: 8 * 3600 * 1000,
      });
      res.json({ authenticated: true, username: parsed.username });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ authenticated: false });
  });

  return router;
}
