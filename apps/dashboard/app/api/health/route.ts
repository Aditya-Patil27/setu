export const dynamic = 'force-dynamic';

/** Liveness for the container: answers without touching the gateway or NATS. */
export function GET() {
  return Response.json({ status: 'ok', service: 'dashboard' });
}
