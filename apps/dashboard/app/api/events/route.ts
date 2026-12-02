import { connect, type NatsConnection } from 'nats';
import { natsUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SUBJECT = 'setu.>';
const RETRY_MS = 5000;
const HEARTBEAT_MS = 15000;
const MAX_CLIENTS = 50;

type State = 'connecting' | 'live' | 'down';
interface Client {
  status: (state: State, message?: string) => void;
  event: (data: unknown) => void;
}

/**
 * One NATS connection per server process, fanned out to every SSE client.
 * It is opened when the first client arrives and closed when the last leaves.
 */
const clients = new Set<Client>();
let hub: { conn?: NatsConnection; state: State; stop: () => Promise<void> } | undefined;

function startHub() {
  let stopped = false;
  const h = {
    conn: undefined as NatsConnection | undefined,
    state: 'connecting' as State,
    stop: async () => {
      stopped = true;
      const conn = h.conn;
      h.conn = undefined;
      await conn?.close().catch(() => undefined);
    },
  };
  const broadcast = (state: State, message?: string) => {
    h.state = state;
    for (const c of clients) c.status(state, message);
  };

  void (async () => {
    while (!stopped && !h.conn) {
      broadcast('connecting');
      try {
        h.conn = await connect({
          servers: natsUrl(),
          name: 'setu-dashboard',
          timeout: 3000,
          maxReconnectAttempts: -1,
          reconnectTimeWait: 2000,
        });
      } catch {
        broadcast('down', `NATS is not reachable at ${natsUrl()}. Retrying…`);
        await new Promise((r) => setTimeout(r, RETRY_MS));
      }
    }
    const conn = h.conn;
    if (stopped || !conn) {
      await conn?.close().catch(() => undefined);
      return;
    }
    broadcast('live');

    void (async () => {
      for await (const s of conn.status()) {
        if (s.type === 'disconnect' || s.type === 'staleConnection') {
          broadcast('down', 'Lost the NATS connection. Reconnecting…');
        } else if (s.type === 'reconnect') {
          broadcast('live');
        }
      }
    })();

    const decoder = new TextDecoder();
    for await (const msg of conn.subscribe(SUBJECT)) {
      let payload: unknown;
      const text = decoder.decode(msg.data);
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
      const data = { subject: msg.subject, payload, at: new Date().toISOString() };
      for (const c of clients) c.event(data);
    }
  })();

  return h;
}

/**
 * Server-Sent Events bridge from NATS `setu.>` to the browser.
 *
 * The broker is reached from here, never from the page, so its address stays
 * server-side. If NATS is down the stream stays open and reports `down` as a
 * status event, then keeps retrying. At most MAX_CLIENTS streams are served;
 * beyond that the answer is 503.
 *
 * Events are platform-wide: payloads carry projectId and the bus is not
 * partitioned per tenant, so this feed suits an operator console, not a
 * multi-tenant one.
 */
export function GET(request: Request) {
  if (clients.size >= MAX_CLIENTS) {
    return new Response('too many event streams', { status: 503, headers: { 'retry-after': '5' } });
  }

  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let client: Client | undefined;
  let closed = false;

  const release = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    if (client) clients.delete(client);
    if (clients.size === 0 && hub) {
      const h = hub;
      hub = undefined;
      void h.stop();
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          release();
        }
      };
      client = {
        status: (state, message) => send('status', { state, message }),
        event: (data) => send('event', data),
      };
      clients.add(client);
      hub ??= startHub();
      client.status(hub.state);

      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'));
        } catch {
          release();
        }
      }, HEARTBEAT_MS);

      request.signal.addEventListener('abort', () => {
        release();
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      });
    },
    cancel() {
      release();
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
