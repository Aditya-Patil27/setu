/**
 * M1 — API Gateway: TLS termination, auth, rate limiting, tenant resolution, purpose propagation, routing
 */
import { buildMetricsApp } from '@setu/shared';
import { buildApp } from './app.js';

const PORT = parseInt(process.env.GATEWAY_PORT ?? '3000', 10);
const METRICS_PORT = parseInt(process.env.GATEWAY_METRICS_PORT ?? '9091', 10);

async function main() {
  const app = await buildApp();

  // /metrics lives on its own port so the public listener never serves it.
  // The hook must be added before listen(): Fastify refuses hooks afterwards.
  const metrics = buildMetricsApp(app.metricsRegistry);
  app.addHook('onClose', async () => {
    await metrics.close();
  });

  await app.listen({ port: PORT, host: '0.0.0.0' });
  console.log('[setu:gateway] listening on port %d', PORT);

  await metrics.listen({ port: METRICS_PORT, host: '0.0.0.0' });
  console.log('[setu:gateway] metrics on port %d', METRICS_PORT);
}

main().catch((err) => {
  console.error('[setu:gateway] fatal:', err);
  process.exit(1);
});
