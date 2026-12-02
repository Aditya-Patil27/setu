/**
 * Event publishing, behind an interface.
 *
 * Services publish to NATS when NATS_URL is set and otherwise only log. The
 * contract is deliberately one-sided: publishing is best effort, and a failure
 * to publish never fails the request that caused it. The database write is the
 * source of truth; the event is a notification about it.
 */
export interface EventPublisher {
  publish(subject: string, payload: unknown): Promise<void>;
  /** Flush and release any connection. Optional: the logging publisher holds none. */
  close?(): Promise<void>;
}

export interface EventLog {
  debug: (obj: unknown, msg: string) => void;
  warn: (obj: unknown, msg: string) => void;
}

/** Records nothing but the log line. Used when no NATS_URL is configured. */
export function createLoggingPublisher(log: Pick<EventLog, 'debug'>): EventPublisher {
  return {
    async publish(subject, payload) {
      log.debug({ subject, payload }, 'event published');
    },
  };
}

/** Captures published events. For assertions in tests. */
export function createRecordingPublisher(): EventPublisher & {
  events: Array<{ subject: string; payload: unknown }>;
} {
  const events: Array<{ subject: string; payload: unknown }> = [];
  return {
    events,
    async publish(subject, payload) {
      events.push({ subject, payload });
    },
  };
}

/** The slice of a nats connection this module uses. */
interface NatsConnection {
  publish(subject: string, data: Uint8Array): void;
  drain(): Promise<void>;
  isClosed(): boolean;
}

export interface NatsPublisherOptions {
  /** How long to wait for the first connection before giving up on it. */
  connectTimeoutMs?: number;
  /** Minimum gap between reconnect attempts while NATS is unreachable. */
  retryAfterMs?: number;
}

/**
 * Publishes JSON-encoded events to NATS.
 *
 * The connection is opened once, in the background, at construction. If NATS is
 * unreachable the publisher logs a warning and falls back to logging each event;
 * it never throws and never makes a request wait on a dead broker. While
 * disconnected it retries the connection at most once per `retryAfterMs`, driven
 * by publishes, so a broker that comes up later is picked up without a restart.
 * Once connected, the nats client reconnects by itself.
 */
export function createNatsPublisher(
  url: string,
  log: EventLog,
  opts: NatsPublisherOptions = {},
): EventPublisher {
  const connectTimeout = opts.connectTimeoutMs ?? 3_000;
  const retryAfter = opts.retryAfterMs ?? 15_000;
  const encoder = new TextEncoder();

  let conn: NatsConnection | undefined;
  let connecting: Promise<void> | undefined;
  let lastAttempt = 0;
  let closed = false;

  function attempt(): Promise<void> {
    lastAttempt = Date.now();
    connecting = (async () => {
      try {
        // Imported lazily: services that never set NATS_URL never load the client.
        const { connect } = await import('nats');
        const nc = await connect({
          servers: url,
          timeout: connectTimeout,
          maxReconnectAttempts: -1,
          name: 'setu',
        });
        if (closed) {
          await nc.drain();
          return;
        }
        conn = nc;
        log.debug({ url }, 'connected to NATS');
      } catch (err) {
        log.warn(
          { err: err instanceof Error ? err.message : String(err), url },
          'NATS unreachable; events are logged instead of published',
        );
      } finally {
        connecting = undefined;
      }
    })();
    return connecting;
  }

  void attempt();

  return {
    async publish(subject, payload) {
      if (conn && !conn.isClosed()) {
        try {
          conn.publish(subject, encoder.encode(JSON.stringify(payload)));
          return;
        } catch (err) {
          log.warn(
            { err: err instanceof Error ? err.message : String(err), subject },
            'NATS publish failed; event logged instead',
          );
        }
      } else {
        conn = undefined;
        if (!closed && !connecting && Date.now() - lastAttempt >= retryAfter) void attempt();
      }
      log.debug({ subject, payload }, 'event published (NATS down, logged only)');
    },

    async close() {
      closed = true;
      if (connecting) await connecting;
      const nc = conn;
      conn = undefined;
      if (nc && !nc.isClosed()) await nc.drain().catch(() => undefined);
    },
  };
}

/**
 * The publisher a service should use: NATS when NATS_URL is set, else logging.
 */
export function createEventPublisherFromEnv(log: EventLog): EventPublisher {
  const url = process.env.NATS_URL;
  return url ? createNatsPublisher(url, log) : createLoggingPublisher(log);
}
