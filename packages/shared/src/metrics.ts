import Fastify, { type FastifyInstance } from 'fastify';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Prometheus metrics for a Fastify service.
 *
 * Every service calls this once from buildApp, right after CORS and before its
 * own routes, so the hooks below see every request. Each call builds its own
 * Registry rather than using prom-client's global one: the test suites build
 * many apps in one process, and a shared registry would throw on the second
 * registration of the same metric name.
 *
 * `/metrics` sits at the root, outside every service's `/v1` prefix, and does
 * not read the signed context headers — Prometheus scrapes it over the compose
 * network with no credentials. The gateway only proxies `/v1/*`, so the
 * endpoint is not reachable from outside through it.
 */

/** Seconds. Spans a cache hit through to the gateway's 5 s upstream timeout. */
const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/** Label used when no route matched, so a scanner cannot mint unbounded series. */
const UNMATCHED_ROUTE = 'unmatched';

export function registerMetrics(
  app: FastifyInstance,
  serviceName: string,
  opts: { expose?: boolean } = {},
): Registry {
  const registry = new Registry();
  registry.setDefaultLabels({ service: serviceName });
  collectDefaultMetrics({ register: registry });

  const labelNames = ['service', 'method', 'route', 'status'] as const;

  const requests = new Counter({
    name: 'setu_http_requests_total',
    help: 'HTTP requests handled, by service, method, matched route and status.',
    labelNames,
    registers: [registry],
  });

  const duration = new Histogram({
    name: 'setu_http_request_duration_seconds',
    help: 'HTTP request latency in seconds, by service, method, matched route and status.',
    labelNames,
    buckets: DURATION_BUCKETS,
    registers: [registry],
  });

  const started = new WeakMap<object, bigint>();

  app.addHook('onRequest', async (request) => {
    started.set(request, process.hrtime.bigint());
  });

  app.addHook('onResponse', async (request, reply) => {
    // The route template (`/v1/purposes/:id`), never the raw URL: raw URLs
    // carry ids and would give every object its own time series.
    const route = request.routeOptions?.url ?? UNMATCHED_ROUTE;
    if (route === '/metrics') return;

    const labels = {
      service: serviceName,
      method: request.method,
      route,
      status: String(reply.statusCode),
    };
    requests.inc(labels);

    const t0 = started.get(request);
    if (t0 !== undefined) {
      duration.observe(labels, Number(process.hrtime.bigint() - t0) / 1e9);
    }
  });

  if (opts.expose ?? true) {
    app.get('/metrics', async (_request, reply) => {
      reply.header('content-type', registry.contentType);
      return registry.metrics();
    });
  }

  return registry;
}

/**
 * A tiny Fastify app that serves only `/metrics` for an existing registry.
 * Listen on an internal-only port; everything else is 404.
 */
export function buildMetricsApp(registry: Registry): FastifyInstance {
  const app = Fastify();
  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', registry.contentType);
    return registry.metrics();
  });
  return app;
}
