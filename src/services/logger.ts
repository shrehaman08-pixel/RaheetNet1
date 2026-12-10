/** Structured logger that redacts potential secret tokens before output. */

const SECRET_PATTERN =
  /(AIza[0-9A-Za-z_-]{20,}|Bearer\s+[0-9A-Za-z._-]+|ya29\.[0-9A-Za-z_-]+|([?&]key=)[^&\s]+)/g;

function sanitizeValue(input: unknown): unknown {
  if (typeof input === 'string') {
    return input.replace(SECRET_PATTERN, '[REDACTED]');
  }
  if (Array.isArray(input)) {
    return input.map(sanitizeValue);
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      if (/key|secret|token|passcode|password|authorization/i.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeValue(val);
      }
    }
    return out;
  }
  return input;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV === 'test') return;
    console.log(
      JSON.stringify({
        level: 'info',
        message: sanitizeValue(message),
        ...(meta ? { meta: sanitizeValue(meta) } : {}),
        ts: new Date().toISOString(),
      }),
    );
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV === 'test') return;
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: sanitizeValue(message),
        ...(meta ? { meta: sanitizeValue(meta) } : {}),
        ts: new Date().toISOString(),
      }),
    );
  },
  error(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV === 'test') return;
    console.error(
      JSON.stringify({
        level: 'error',
        message: sanitizeValue(message),
        ...(meta ? { meta: sanitizeValue(meta) } : {}),
        ts: new Date().toISOString(),
      }),
    );
  },
};
