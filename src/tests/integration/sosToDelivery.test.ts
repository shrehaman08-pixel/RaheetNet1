import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { loadConfig } from '../../services/config';
import { MemoryStore } from '../../services/memoryStore';
import { invalidateRoutesCache } from '../../services/routesApi';
import { invalidateWeatherCache } from '../../services/weatherApi';
import type { DeliveryOrder, PaginatedResult } from '../../types/domain';

async function startTestServer(options: Parameters<typeof createApp>[0] = {}) {
  const { app, store, config } = createApp(options);
  await store.ensureSeeded();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl, store, config };
}

describe('Integration: SOS to Delivery & Autonomy Limits', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    invalidateRoutesCache();
    invalidateWeatherCache();
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  });

  it('auto-dispatches low-risk Telugu SOS, gates high-risk Hindi SOS on coordinator sign-in, and delivers end-to-end', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const baseConfig = {
      ...loadConfig(),
      demoMode: true,
      geminiApiKey: '',
      googleMapsServerKey: '',
      googleMapsBrowserKey: 'browser-referrer-restricted-key',
      coordinatorAuthSecret: 'test-secret-key-32-characters-long',
      coordinatorUsername: 'coordinator',
      coordinatorPasscode: 'rahat-test-pass',
    };

    const { server, baseUrl, store } = await startTestServer({
      config: baseConfig,
      store: new MemoryStore(),
    });
    servers.push(server);

    // 1. Verify security headers & that /api/config never leaks server secrets
    const cfgRes = await fetch(`${baseUrl}/api/config`);
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(cfgRes.headers.get('x-frame-options')).toBe('DENY');
    const cfgJson = (await cfgRes.json()) as Record<string, unknown>;
    expect(cfgJson.mapsBrowserKey).toBe('browser-referrer-restricted-key');
    expect(cfgJson).not.toHaveProperty('geminiApiKey');
    expect(cfgJson).not.toHaveProperty('googleMapsServerKey');
    expect(cfgJson).not.toHaveProperty('coordinatorAuthSecret');

    // 2. Low-risk Telugu SOS -> Srikakulam -> Autonomous DISPATCHED
    const lowRiskRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: 'శ్రీకాకుళం శిబిరంలో 40 మందికి తక్షణమే 150 లీటర్ల నీరు, 30 ఆహార కిట్లు పంపండి.',
        waitingMinutes: 20,
      }),
    });
    expect(lowRiskRes.status).toBe(201);
    const lowRiskData = (await lowRiskRes.json()) as { order: DeliveryOrder };
    expect(lowRiskData.order.status).toBe('DISPATCHED');
    expect(lowRiskData.order.requiresHumanApproval).toBe(false);
    expect(lowRiskData.order.riskLevel).toBe('low');

    // 3. High-risk Hindi SOS -> Machilipatnam -> AWAITING_APPROVAL
    const highRiskRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText:
          'मछलीपट्टनम में बाढ़ से 60 लोग फंसे हैं जिनमें बुजुर्ग और घायल शामिल हैं। तुरंत 200 लीटर पानी और 40 खाने के पैकेट भेजें।',
        waitingMinutes: 50,
      }),
    });
    expect(highRiskRes.status).toBe(201);
    const highRiskData = (await highRiskRes.json()) as { order: DeliveryOrder };
    expect(highRiskData.order.status).toBe('AWAITING_APPROVAL');
    expect(highRiskData.order.requiresHumanApproval).toBe(true);
    expect(highRiskData.order.riskLevel).toBe('high');

    // 4. Unauthenticated approval must fail with 401
    const unauthApprove = await fetch(`${baseUrl}/api/orders/${highRiskData.order.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(unauthApprove.status).toBe(401);

    // 5. Coordinator signs in -> captures HttpOnly session cookie -> approves order
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'coordinator', passcode: 'rahat-test-pass' }),
    });
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie');
    expect(setCookie).toBeTruthy();
    const cookiePair = setCookie!.split(';')[0]!;

    // Attempting to mark an AWAITING_APPROVAL order DELIVERED before approval must return 409
    const prematureDeliver = await fetch(`${baseUrl}/api/orders/${highRiskData.order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    expect(prematureDeliver.status).toBe(409);

    const approveRes = await fetch(`${baseUrl}/api/orders/${highRiskData.order.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ note: 'Escort cleared for delta squall' }),
    });
    expect(approveRes.status).toBe(200);
    const approvedData = (await approveRes.json()) as { order: DeliveryOrder };
    expect(approvedData.order.status).toBe('DISPATCHED');
    expect(approvedData.order.approvedBy).toBe('coordinator');

    // 6. Advance status to IN_TRANSIT -> DELIVERED; check stock committed & vehicle freed
    const transitRes = await fetch(`${baseUrl}/api/orders/${highRiskData.order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ status: 'IN_TRANSIT' }),
    });
    expect(transitRes.status).toBe(200);

    const deliveredRes = await fetch(`${baseUrl}/api/orders/${highRiskData.order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    expect(deliveredRes.status).toBe(200);
    const deliveredData = (await deliveredRes.json()) as { order: DeliveryOrder };
    expect(deliveredData.order.status).toBe('DELIVERED');

    const vehicleAfter = await store.getVehicle(deliveredData.order.vehicleId!);
    expect(vehicleAfter?.status).toBe('available');

    // 7. Pagination check
    const page1Res = await fetch(`${baseUrl}/api/orders?page=1&limit=1`);
    expect(page1Res.status).toBe(200);
    const page1 = (await page1Res.json()) as PaginatedResult<DeliveryOrder>;
    expect(page1.items).toHaveLength(1);
    expect(page1.total).toBe(2);
    expect(page1.totalPages).toBe(2);
  });

  it('calls mocked Gemini, Weather, and Routes APIs and uses caches on subsequent queries', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    let geminiCalls = 0;
    let weatherCalls = 0;
    let routesCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('generativelanguage.googleapis.com')) {
        geminiCalls += 1;
        if (url.includes('generateContent')) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          language: 'en',
                          locationName: 'Srikakulam',
                          severity: 'medium',
                          peopleAffected: 30,
                          vulnerableGroups: ['elderly'],
                          supplies: [{ item: 'water_liters', quantity: 100 }],
                          summary: 'Srikakulam needs 100L water for 30 people.',
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }
      if (url.includes('weather.googleapis.com')) {
        weatherCalls += 1;
        return new Response(
          JSON.stringify({
            temperature: { degrees: 28 },
            wind: { speed: { value: 22 } },
            precipitation: { qpf: { quantity: 4 } },
            weatherCondition: { description: { text: 'Light breeze' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('routes.googleapis.com')) {
        routesCalls += 1;
        return new Response(
          JSON.stringify({
            routes: [
              {
                distanceMeters: 105000,
                duration: '6600s',
                polyline: { encodedPolyline: '' },
                routeLabels: ['DEFAULT_ROUTE'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    };

    const config = {
      ...loadConfig(),
      demoMode: false,
      geminiApiKey: 'mock-gemini',
      googleMapsServerKey: 'mock-maps-server',
    };

    const { server, baseUrl } = await startTestServer({
      config,
      store: new MemoryStore(),
      fetchImpl: mockFetch,
    });
    servers.push(server);

    const sosPayload = {
      rawText: 'Srikakulam camp needs 100L water for 30 elderly residents.',
    };

    const r1 = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sosPayload),
    });
    expect(r1.status).toBe(201);
    const weatherAfterFirst = weatherCalls;
    const routesAfterFirst = routesCalls;
    expect(geminiCalls).toBeGreaterThanOrEqual(1);
    expect(weatherAfterFirst).toBeGreaterThanOrEqual(1);
    expect(routesAfterFirst).toBeGreaterThanOrEqual(1);

    // Second identical location query should hit Weather & Route caches
    const r2 = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sosPayload),
    });
    expect(r2.status).toBe(201);
    expect(weatherCalls).toBe(weatherAfterFirst);
    expect(routesCalls).toBe(routesAfterFirst);
  });
});
