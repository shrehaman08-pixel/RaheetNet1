import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { loadConfig } from '../../services/config';
import { MemoryStore } from '../../services/memoryStore';
import type { DeliveryOrder, NegotiationLogEntry, PaginatedResult } from '../../types/domain';

describe('Integration: Safety Guardian Veto & Live Disruption Re-Plan', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('vetoes flooded SH-216 lowland road, re-plans via elevated bypass, and re-plans live on vehicle breakdown', async () => {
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

    const { app, store } = createApp({ config, store: new MemoryStore() });
    await store.ensureSeeded();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // 1. Submit Kakinada SOS: Round 1 fastest route (corr-raj-kak-lowland) is flooded -> VETOED -> re-planned to corr-inland-elevated
    const sosRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText:
          'Urgent SOS from Kakinada shelter: 85 people including 12 infants stranded. Need 300 liters water and 60 food kits.',
      }),
    });
    expect(sosRes.status).toBe(201);
    const sosData = (await sosRes.json()) as {
      order: DeliveryOrder;
      negotiationLogs: NegotiationLogEntry[];
    };

    expect(sosData.order.status).toBe('DISPATCHED');
    expect(sosData.order.route?.corridorId).toBe('corr-inland-elevated');
    expect(sosData.order.negotiationRoundCount).toBeGreaterThanOrEqual(2);

    const hasVetoLog = sosData.negotiationLogs.some(
      (l) => l.entryType === 'VETO' && l.violatedRules?.includes('RULE_HAZARD_INTERSECTION'),
    );
    const hasReplanLog = sosData.negotiationLogs.some((l) => l.entryType === 'REPLAN');
    expect(hasVetoLog).toBe(true);
    expect(hasReplanLog).toBe(true);

    // 2. Unauthenticated Disrupt must return 401
    const unauthDisrupt = await fetch(`${baseUrl}/api/disrupt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'vehicle_breakdown',
        targetId: sosData.order.vehicleId,
      }),
    });
    expect(unauthDisrupt.status).toBe(401);

    // 3. Coordinator signs in and breaks down the assigned vehicle -> order re-plans live onto backup vehicle!
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'coordinator', passcode: 'rahat-test-pass' }),
    });
    const cookiePair = loginRes.headers.get('set-cookie')!.split(';')[0]!;

    const originalVehicleId = sosData.order.vehicleId!;
    const disruptRes = await fetch(`${baseUrl}/api/disrupt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({
        type: 'vehicle_breakdown',
        targetId: originalVehicleId,
        reason: 'Axle failure in floodwater',
      }),
    });
    expect(disruptRes.status).toBe(200);
    const disruptData = (await disruptRes.json()) as {
      affectedOrders: DeliveryOrder[];
      negotiationLogs: NegotiationLogEntry[];
    };

    expect(disruptData.affectedOrders).toHaveLength(1);
    const replannedOrder = disruptData.affectedOrders[0]!;
    expect(replannedOrder.status).toBe('DISPATCHED');
    expect(replannedOrder.vehicleId).not.toBe(originalVehicleId);

    const logsRes = await fetch(`${baseUrl}/api/negotiations?page=1&limit=20`);
    const logsJson = (await logsRes.json()) as PaginatedResult<NegotiationLogEntry>;
    expect(logsJson.items.some((l) => l.entryType === 'DISRUPTION')).toBe(true);
  });
});
