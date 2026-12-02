import { connect, type NatsConnection } from 'nats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETU, createNatsPublisher, createEventPublisherFromEnv } from '@setu/shared';

/**
 * The NATS publisher against the running broker:
 *
 *   docker compose up -d nats
 *
 * Skipped, loudly, when no broker answers. The fallback tests need no broker.
 */

const URL = process.env.NATS_TEST_URL ?? 'nats://localhost:4222';

async function tryConnect(): Promise<NatsConnection | undefined> {
  try {
    return await connect({ servers: URL, timeout: 2_000, maxReconnectAttempts: 0 });
  } catch {
    /* c8 ignore next */ return undefined;
  }
}

const probe = await tryConnect();
if (!probe)
  console.warn(`[events-nats] live tests skipped: no NATS at ${URL} (docker compose up -d nats)`);

function recorder() {
  const lines: Array<{ level: string; msg: string; obj: unknown }> = [];
  return {
    lines,
    debug: (obj: unknown, msg: string) => lines.push({ level: 'debug', msg, obj }),
    warn: (obj: unknown, msg: string) => lines.push({ level: 'warn', msg, obj }),
  };
}

describe.skipIf(!probe)('NATS publisher (live broker)', () => {
  let sub: NatsConnection;

  beforeAll(() => {
    sub = probe!;
  });
  afterAll(async () => {
    await sub.drain();
  });

  it('delivers a JSON-encoded event to a subscriber', async () => {
    const log = recorder();
    const pub = createNatsPublisher(URL, log);
    const subject = `${SETU.EVENTS.CONSENT_CHANGED}.test-${Date.now()}`;

    const subscription = sub.subscribe(subject, { max: 1 });
    await sub.flush();
    const received = (async () => {
      for await (const m of subscription) return JSON.parse(new TextDecoder().decode(m.data));
    })();

    // The connection opens in the background; publish until it is up.
    const payload = { projectId: 'p-1', purpose: 'support_chat', action: 'granted' };
    const deadline = Date.now() + 5_000;
    while (log.lines.every((l) => l.msg !== 'connected to NATS') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
    }
    await pub.publish(subject, payload);

    expect(await received).toEqual(payload);
    expect(log.lines.some((l) => l.level === 'warn')).toBe(false);
    await pub.close!();
  });

  it('createEventPublisherFromEnv uses NATS when NATS_URL is set', async () => {
    const prior = process.env.NATS_URL;
    process.env.NATS_URL = URL;
    try {
      const log = recorder();
      const pub = createEventPublisherFromEnv(log);
      expect(pub.close).toBeTypeOf('function');
      await pub.close!();
    } finally {
      if (prior === undefined) delete process.env.NATS_URL;
      else process.env.NATS_URL = prior;
    }
  });
});

describe('NATS publisher (broker down)', () => {
  // Nothing listens on port 1.
  const DEAD = 'nats://127.0.0.1:1';

  it('warns once, falls back to logging, and never throws', async () => {
    const log = recorder();
    const pub = createNatsPublisher(DEAD, log, { connectTimeoutMs: 500 });

    // Publishing before the first connect attempt resolves must not wait or throw.
    await expect(pub.publish('setu.test', { n: 1 })).resolves.toBeUndefined();

    await pub.close!();
    await expect(pub.publish('setu.test', { n: 2 })).resolves.toBeUndefined();

    const warns = log.lines.filter((l) => l.level === 'warn');
    expect(warns).toHaveLength(1);
    expect(warns[0].msg).toMatch(/NATS unreachable/);
    const logged = log.lines.filter((l) => l.msg.startsWith('event published'));
    expect(logged.map((l) => (l.obj as { payload: { n: number } }).payload.n)).toEqual([1, 2]);
  });

  it('falls back to logging when NATS_URL is unset', async () => {
    const prior = process.env.NATS_URL;
    delete process.env.NATS_URL;
    try {
      const log = recorder();
      const pub = createEventPublisherFromEnv(log);
      await pub.publish('setu.test', { ok: true });
      expect(log.lines).toHaveLength(1);
      expect(log.lines[0].level).toBe('debug');
    } finally {
      if (prior !== undefined) process.env.NATS_URL = prior;
    }
  });
});
