import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { loadConfig } from '../../services/config';
import { MemoryStore } from '../../services/memoryStore';
import type { DeliveryOrder, NegotiationLogEntry } from '../../types/domain';

describe('Integration: No Safe Route Escalation & Zero Leaked Inventory', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('escalates when all routes to Kakinada are flooded and releases all reserved inventory', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const config = {
      ...loadConfig(),
      demoMode: true,
      geminiApiKey: '',
      googleMapsServerKey: '',
      coordinatorAuthSecret: 'test-secret-key-32-characters-long',
      coordinatorUsername: 'coordinator',
      coordinatorPasscode: 'rahat-test-pass',
    };

    const store = new MemoryStore();
    const { app } = createApp({ config, store });
    await store.ensureSeeded();

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Coordinator floods the only remaining safe corridor to Kakinada (SH-40 Elevated Bypass)
    // and also blocks Vijayawada synthetic fallback by adding a Kakinada terminal flood perimeter
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'coordinator', passcode: 'rahat-test-pass' }),
    });
    const cookiePair = loginRes.headers.get('set-cookie')!.split(';')[0]!;

    // 1. Dispatch an active Kakinada order via SH-40 Elevated Bypass first
    const initialSosRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText:
          'Critical SOS Kakinada: 90 stranded people need 300 liters water and 50 food kits.',
      }),
    });
    expect(initialSosRes.status).toBe(201);
    const initialData = (await initialSosRes.json()) as { order: DeliveryOrder };
    expect(initialData.order.status).toBe('DISPATCHED');

    // 2. Now flood SH-40 Elevated Bypass via Disrupt: active order must escalate & release stock/vehicle!
    const disruptRes = await fetch(`${baseUrl}/api/disrupt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({
        type: 'flood_road',
        targetId: 'corr-inland-elevated',
        reason: 'Yeleru dam release submerged SH-40 bypass',
      }),
    });
    expect(disruptRes.status).toBe(200);
    const disruptData = (await disruptRes.json()) as {
      affectedOrders: DeliveryOrder[];
      negotiationLogs: NegotiationLogEntry[];
    };
    expect(disruptData.affectedOrders).toHaveLength(1);
    expect(disruptData.affectedOrders[0]!.status).toBe('ESCALATED_NO_SAFE_ROUTE');
    expect(disruptData.affectedOrders[0]!.route).toBeUndefined();
    expect(disruptData.affectedOrders[0]!.vehicleId).toBeUndefined();

    // Verify stored order also has no stale route/vehicle
    const storedAfterDisrupt = await store.getOrder(initialData.order.id);
    expect(storedAfterDisrupt?.status).toBe('ESCALATED_NO_SAFE_ROUTE');
    expect(storedAfterDisrupt?.route).toBeUndefined();
    expect(storedAfterDisrupt?.vehicleId).toBeUndefined();

    // 3. Subsequent SOS for Kakinada also escalates immediately as No Safe Route
    const sosRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: 'SOS Kakinada follow-up: 45 people need 150 liters water and 20 medical kits.',
      }),
    });
    expect(sosRes.status).toBe(201);
    const data = (await sosRes.json()) as {
      order: DeliveryOrder;
      negotiationLogs: NegotiationLogEntry[];
    };

    expect(data.order.status).toBe('ESCALATED_NO_SAFE_ROUTE');
    expect(data.order.escalationReason).toContain('No safe route');
    expect(data.negotiationLogs.some((l) => l.entryType === 'ESCALATED')).toBe(true);

    // Crucial invariant: zero leaked inventory reservations across every warehouse!
    const warehouses = await store.getAllWarehouses();
    for (const wh of warehouses) {
      for (const stockItem of Object.values(wh.stock)) {
        expect(stockItem.reservedUnits).toBe(0);
      }
    }
  });
});
