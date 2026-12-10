import crypto from 'node:crypto';
import type { AppConfig } from './config';

export const SESSION_COOKIE_NAME = 'rahatnet_coord_session';

export interface CoordinatorSessionPayload {
  username: string;
  role: 'coordinator';
  exp: number;
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function sign(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function constantTimeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Verifies coordinator login credentials in constant time. */
export function verifyCoordinatorCredentials(
  username: string,
  passcode: string,
  config: AppConfig,
): boolean {
  return (
    constantTimeCompare(username.trim(), config.coordinatorUsername) &&
    constantTimeCompare(passcode, config.coordinatorPasscode)
  );
}

/** Issues an HMAC-SHA256 signed session token valid for 8 hours. */
export function issueSessionToken(
  username: string,
  secret: string,
  ttlMs = 8 * 3600 * 1000,
): string {
  const payload: CoordinatorSessionPayload = {
    username,
    role: 'coordinator',
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = sign(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

/** Verifies a signed session token and returns the payload if valid and unexpired. */
export function verifySessionToken(
  token: string | undefined,
  secret: string,
): CoordinatorSessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = sign(encodedPayload, secret);
  if (!constantTimeCompare(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as CoordinatorSessionPayload;
    if (
      parsed.role !== 'coordinator' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Parses Cookie header safely without pulling an external cookie-parser package. */
export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}
