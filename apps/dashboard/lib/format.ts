const DATE = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});

/** UTC, so the server render and any later render agree. */
export function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : `${DATE.format(d)} UTC`;
}

export function fmtInt(n: number | undefined): string {
  return n === undefined || !Number.isFinite(n) ? '—' : new Intl.NumberFormat('en-IN').format(n);
}

export function fmtRate(perSecond: number | undefined): string {
  if (perSecond === undefined || !Number.isFinite(perSecond)) return '—';
  if (perSecond >= 10) return `${perSecond.toFixed(0)} req/s`;
  if (perSecond >= 0.1) return `${perSecond.toFixed(2)} req/s`;
  return `${(perSecond * 60).toFixed(1)} req/min`;
}

export function fmtMs(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—';
  const ms = seconds * 1000;
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(ms < 10 ? 1 : 0)} ms`;
}

export function fmtPct(ratio: number | undefined, digits = 2): string {
  if (ratio === undefined || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}

export const shortId = (id: string): string => `${id.slice(0, 8)}…`;
export const shortHash = (h: string): string => `${h.slice(0, 10)}…${h.slice(-6)}`;
