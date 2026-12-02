import { prometheusUrl } from './config';

export type PromResult<T> = { ok: true; data: T } | { ok: false; message: string };

export interface Sample {
  labels: Record<string, string>;
  value: number;
}
export interface Series {
  labels: Record<string, string>;
  points: [number, number][];
}

const TIMEOUT_MS = 3000;

async function call(path: string, params: Record<string, string>): Promise<PromResult<unknown>> {
  const url = new URL(`/api/v1/${path}`, prometheusUrl());
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = (await res.json()) as {
      status: string;
      data?: { result: unknown };
      error?: string;
    };
    if (body.status !== 'success') {
      return { ok: false, message: body.error ?? 'Prometheus rejected the query.' };
    }
    return { ok: true, data: body.data?.result };
  } catch {
    return { ok: false, message: `Prometheus is not reachable at ${prometheusUrl()}.` };
  }
}

/** Instant query. NaN (a ratio over zero requests) comes back as null-like NaN. */
export async function instant(query: string): Promise<PromResult<Sample[]>> {
  const res = await call('query', { query });
  if (!res.ok) return res;
  const rows = res.data as { metric: Record<string, string>; value: [number, string] }[];
  return {
    ok: true,
    data: rows.map((r) => ({ labels: r.metric, value: Number(r.value[1]) })),
  };
}

export async function range(
  query: string,
  windowSeconds: number,
  stepSeconds: number,
): Promise<PromResult<Series[]>> {
  const end = Math.floor(Date.now() / 1000);
  const res = await call('query_range', {
    query,
    start: String(end - windowSeconds),
    end: String(end),
    step: String(stepSeconds),
  });
  if (!res.ok) return res;
  const rows = res.data as { metric: Record<string, string>; values: [number, string][] }[];
  return {
    ok: true,
    data: rows.map((r) => ({
      labels: r.metric,
      points: r.values.map(([t, v]) => [t, Number(v)] as [number, number]),
    })),
  };
}

/** The first sample's value, or undefined when the query matched nothing. */
export const scalar = (samples: Sample[]): number | undefined => samples[0]?.value;
