import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildMetricsApp, registerMetrics } from '@setu/shared';
import { buildApp as buildConsent } from '../../services/consent/src/app.js';
import { buildApp as buildGateway } from '../../services/gateway/src/app.js';
import { createRecordingPublisher } from '../../services/consent/src/events.js';
import { testPool } from '../helpers/fixtures.js';
import { TEST_SECRET } from '../helpers/http.js';

/** Value of one series from Prometheus text exposition, or undefined. */
function sample(text: string, name: string, labels: Record<string, string>): number | undefined {
  for (const line of text.split('\n')) {
    if (!line.startsWith(`${name}{`)) continue;
    if (Object.entries(labels).every(([k, v]) => line.includes(`${k}="${v}"`))) {
      return Number(line.slice(line.lastIndexOf(' ') + 1));
    }
  }
  return undefined;
}

describe('registerMetrics', () => {
  it('counts requests by matched route template, not raw URL', async () => {
    const app = Fastify();
    registerMetrics(app, 'demo');
    app.get('/items/:id', async () => ({ ok: true }));
    app.get('/boom', async (_req, reply) => reply.status(500).send({ error: 'x' }));
    await app.ready();

    await app.inject({ method: 'GET', url: '/items/1' });
    await app.inject({ method: 'GET', url: '/items/2' });
    await app.inject({ method: 'GET', url: '/boom' });
    await app.inject({ method: 'GET', url: '/no/such/path' });

    const res = await app.inject({ method: 'GET', url: '/metrics' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    const text = res.body;

    expect(
      sample(text, 'setu_http_requests_total', {
        service: 'demo',
        method: 'GET',
        route: '/items/:id',
        status: '200',
      }),
    ).toBe(2);
    expect(sample(text, 'setu_http_requests_total', { route: '/boom', status: '500' })).toBe(1);
    expect(sample(text, 'setu_http_requests_total', { route: 'unmatched', status: '404' })).toBe(1);
    expect(text).not.toContain('/items/1');
    expect(text).not.toContain('route="/metrics"');
    expect(text).toMatch(/setu_http_request_duration_seconds_bucket\{[^}]*le="0\.05"/);
    // prom-client default process metrics
    expect(text).toContain('process_cpu_user_seconds_total');
    expect(text).toContain('nodejs_eventloop_lag_seconds');

    await app.close();
  });

  it('can be registered on many apps in one process', async () => {
    const a = Fastify();
    const b = Fastify();
    registerMetrics(a, 'a');
    registerMetrics(b, 'b');
    await Promise.all([a.ready(), b.ready()]);
    await a.close();
    await b.close();
  });
});

describe('service /metrics endpoints', () => {
  it('consent serves /metrics with no auth headers and counts its own traffic', async () => {
    const app = await buildConsent({
      pools: { control: testPool('control') },
      events: createRecordingPublisher(),
      signingSecret: TEST_SECRET,
    });
    await app.ready();

    // Unauthenticated: a /v1 route would answer 401, /metrics must not.
    const denied = await app.inject({ method: 'GET', url: '/v1/purposes' });
    expect(denied.statusCode).toBe(401);

    const res = await app.inject({ method: 'GET', url: '/metrics' });
    expect(res.statusCode).toBe(200);
    expect(
      sample(res.body, 'setu_http_requests_total', {
        service: 'consent',
        route: '/v1/purposes',
        status: '401',
      }),
    ).toBe(1);

    await app.close();
  });

  it('gateway 404s /metrics on its public app and serves it from the metrics app', async () => {
    const app = await buildGateway({
      pools: { runtime: testPool('runtime') },
      signingSecret: TEST_SECRET,
      jwtSecret: 'test-jwt',
    });
    await app.ready();

    expect((await app.inject({ method: 'GET', url: '/metrics' })).statusCode).toBe(404);
    // Under /v1 the gateway demands a credential, so metrics are not reachable that way.
    expect((await app.inject({ method: 'GET', url: '/v1/metrics' })).statusCode).toBe(401);

    const internal = buildMetricsApp(app.metricsRegistry);
    const res = await internal.inject({ method: 'GET', url: '/metrics' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('process_cpu_user_seconds_total');
    expect(res.body).toContain('service="gateway"');
    expect((await internal.inject({ method: 'GET', url: '/v1/anything' })).statusCode).toBe(404);

    await internal.close();
    await app.close();
  });
});
