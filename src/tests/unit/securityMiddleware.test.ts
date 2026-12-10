import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { loadConfig } from '../../services/config';
import { MemoryStore } from '../../services/memoryStore';

describe('Security Middleware (Rate Limit, Size Limit, Safe Errors)', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    delete process.env.DISABLE_RATE_LIMIT;
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('enforces sliding-window rate limits, JSON size limits, and safe error responses', async () => {
    process.env.DISABLE_RATE_LIMIT = 'false';
    const config = {
      ...loadConfig(),
      demoMode: true,
      rateLimitWindowMs: 60000,
      rateLimitMaxRead: 3,
      rateLimitMaxWrite: 2,
    };

    const { app, store } = createApp({ config, store: new MemoryStore() });
    await store.ensureSeeded();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Malformed JSON returns safe 400 error without stack trace
    const badJsonRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    expect(badJsonRes.status).toBe(400);
    const badJsonBody = (await badJsonRes.json()) as { error: { code: string; message: string } };
    expect(badJsonBody.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(badJsonBody)).not.toContain('SyntaxError');

    // Payload exceeding 32kb returns 413
    const hugeRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText: 'x'.repeat(40000) }),
    });
    expect(hugeRes.status).toBe(413);

    // Rate limit on write endpoints (2 allowed, 3rd returns 429)
    const rateLimitedRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText: 'Need help' }),
    });
    expect(rateLimitedRes.status).toBe(429);
    const rateBody = (await rateLimitedRes.json()) as { error: { code: string } };
    expect(rateBody.error.code).toBe('RATE_LIMITED');
  });
});
