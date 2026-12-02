import { gatewayUrl, setuKey } from './config';

export type Failure = {
  ok: false;
  kind: 'no-key' | 'unreachable' | 'http';
  status?: number;
  code?: string;
  message: string;
};
export type Result<T> = { ok: true; data: T } | Failure;

const TIMEOUT_MS = 4000;

interface Options {
  method?: 'GET' | 'POST';
  /** Bound as x-setu-purpose. Only record routes need one. */
  purpose?: string;
}

/**
 * Call the gateway under /v1 with the project key.
 *
 * Never throws: a down gateway, a missing key and a refused request are all
 * ordinary states for a dashboard, and each page renders them as such.
 */
export async function gw<T>(path: string, opts: Options = {}): Promise<Result<T>> {
  const key = setuKey();
  if (!key) {
    return {
      ok: false,
      kind: 'no-key',
      message: 'SETU_KEY is not set. Run `node scripts/seed.mjs` and start the dashboard with it.',
    };
  }

  const headers: Record<string, string> = { authorization: `Bearer ${key}` };
  if (opts.purpose) headers['x-setu-purpose'] = opts.purpose;

  let res: Response;
  try {
    res = await fetch(new URL(`/v1${path}`, gatewayUrl()), {
      method: opts.method ?? 'GET',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      ok: false,
      kind: 'unreachable',
      message: `Could not reach the gateway at ${gatewayUrl()}. Is it running?`,
    };
  }

  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }

  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } } | undefined)?.error;
    return {
      ok: false,
      kind: 'http',
      status: res.status,
      code: err?.code,
      message: err?.message ?? `The gateway answered ${res.status}.`,
    };
  }
  return { ok: true, data: body as T };
}

/** Gateway liveness. /health is the one route that needs no key. */
export async function gatewayHealth(): Promise<{ up: boolean; latencyMs?: number }> {
  const started = performance.now();
  try {
    const res = await fetch(new URL('/health', gatewayUrl()), {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { up: res.ok, latencyMs: Math.round(performance.now() - started) };
  } catch {
    return { up: false };
  }
}

export interface Purpose {
  id: string;
  name: string;
  description: string;
  legalBasis: string;
  createdAt: string;
}

export interface Consent {
  id: string;
  principalId: string;
  purposeId: string;
  purpose: string;
  fields: string[];
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  status: string;
}

export interface AuditRecord {
  id: string;
  seq: number;
  principalId: string;
  purpose: string | null;
  action: string;
  resource: string;
  fields: string[];
  outcome: string;
  prevHash: string;
  hash: string;
  createdAt: string;
}

export interface ChainVerification {
  intact: boolean;
  checked: number;
  breaks: { seq: string; recordId: string; reason: string; expected: string; found: string }[];
  headHash: string | null;
}

export interface UsageRow {
  service: string;
  metric: string;
  total: number;
  samples: number;
  firstAt: string;
  lastAt: string;
}
