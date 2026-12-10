import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import handler from '../../../api/index';

describe('Integration: Vercel Serverless Entrypoint', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('handles GET /api/health and POST /api/sos through api/index.ts default handler', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const server = http.createServer((req, res) => {
      void handler(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);

    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { status: string; demoMode: boolean };
    expect(healthJson.status).toBe('ok');
    expect(healthJson.demoMode).toBe(true);

    const sosRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: 'Srikakulam camp needs 120 liters water and 25 food kits for 35 people.',
      }),
    });
    expect(sosRes.status).toBe(201);
    const sosJson = (await sosRes.json()) as { order: { status: string } };
    expect(sosJson.order.status).toBe('DISPATCHED');
  });
});
