import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import {
  parseCookies,
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type CoordinatorSessionPayload,
} from '../services/auth';
import type { AppConfig } from '../services/config';
import { logger } from '../services/logger';

export interface AuthenticatedRequest extends Request {
  coordinator?: CoordinatorSessionPayload;
}

/** Applies strict HTTP security headers including CSP compatible with Maps JS API. */
export function securityHeadersMiddleware(config: AppConfig) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' https://maps.googleapis.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "img-src 'self' data: https://maps.gstatic.com https://maps.googleapis.com",
        "connect-src 'self' https://maps.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    );
    if (config.nodeEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

interface RateBucket {
  timestamps: number[];
}

/** Sliding-window IP rate limiter without heavy external dependencies. */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.DISABLE_RATE_LIMIT === 'true') {
      next();
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    if (buckets.size > 5000) {
      for (const [bKey, bucket] of buckets.entries()) {
        if (bucket.timestamps.every((t) => t <= cutoff)) {
          buckets.delete(bKey);
        }
      }
      if (buckets.size > 5000) {
        buckets.clear();
      }
    }

    const existing = buckets.get(key) ?? { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((t) => t > cutoff);

    if (existing.timestamps.length >= options.maxRequests) {
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests from this address. Please wait before retrying.',
        },
      });
      return;
    }

    existing.timestamps.push(now);
    buckets.set(key, existing);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader(
      'X-RateLimit-Remaining',
      String(options.maxRequests - existing.timestamps.length),
    );
    next();
  };
}

/** Extracts and verifies coordinator session from HttpOnly cookie or Bearer header. */
export function extractCoordinatorSession(
  req: Request,
  config: AppConfig,
): CoordinatorSessionPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  return verifySessionToken(cookieToken ?? bearerToken, config.coordinatorAuthSecret);
}

/** Middleware requiring signed-in coordinator authentication for sensitive actions. */
export function requireCoordinator(config: AppConfig) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const session = extractCoordinatorSession(req, config);
    if (!session) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Coordinator sign-in is required to approve orders or trigger disruptions.',
        },
      });
      return;
    }
    req.coordinator = session;
    next();
  };
}

/** Global safe error handler preventing stack trace or secret leakage to clients. */
export function safeErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message ?? 'Invalid request input.',
      },
    });
    return;
  }

  const errObj = err as { type?: string; status?: number; message?: string };
  if (errObj?.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds maximum allowed size.',
      },
    });
    return;
  }

  if (errObj?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
      },
    });
    return;
  }

  logger.error('Unhandled request error', {
    error: err instanceof Error ? err.message : 'unknown',
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred. Please retry.',
    },
  });
}
