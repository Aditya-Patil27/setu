import type { CSSProperties, ReactNode } from 'react';
import type { Failure } from '@/lib/gateway';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="lede">{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  note,
  children,
  className,
}: {
  title?: string;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `panel ${className}` : 'panel'}>
      {title ? (
        <div className="panel-head">
          <h2>{title}</h2>
          {note ? <div className="panel-note">{note}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A row of readings. Each reading is a value paired with the evidence behind it. */
export function Readings({ children }: { children: ReactNode }) {
  return <dl className="readings">{children}</dl>;
}

export function Stat({
  label,
  value,
  hint,
  tone,
  mono,
}: {
  label: string;
  value: string;
  hint?: ReactNode;
  tone?: 'good' | 'bad';
  mono?: boolean;
}) {
  const cls = ['reading-value', tone, mono ? 'mono' : undefined].filter(Boolean).join(' ');
  return (
    <div className="reading">
      <dt>{label}</dt>
      <dd className={cls}>{value}</dd>
      {hint ? <dd className="reading-proof">{hint}</dd> : null}
    </div>
  );
}

export function Badge({
  tone,
  children,
}: {
  tone: 'good' | 'bad' | 'warn' | 'neutral';
  children: ReactNode;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

const TITLES: Record<Failure['kind'], string> = {
  'no-key': 'No API key configured',
  unreachable: 'Gateway not reachable',
  http: 'The gateway refused the request',
};

/** The one place a failed gateway call is explained, so every page says it the same way. */
export function GatewayProblem({ failure }: { failure: Failure }) {
  return (
    <div className="notice error" role="alert">
      <strong>{TITLES[failure.kind]}</strong>
      <p>{failure.message}</p>
      {failure.kind === 'http' && failure.code ? (
        <p className="mono">
          {failure.status} {failure.code}
        </p>
      ) : null}
    </div>
  );
}

/** The product mark: one masonry arch under a deck. */
export function ArchMark() {
  return (
    <svg className="arch-mark" viewBox="0 0 32 24" aria-hidden="true">
      <path d="M1 4h30" strokeWidth="2.5" />
      <path d="M4 22V12a12 8 0 0 1 24 0v10" strokeWidth="2" />
      <path d="M1 22.5h30" strokeWidth="1" />
    </svg>
  );
}

export type SpanState = 'up' | 'down' | 'unknown';
export interface BridgeSpan {
  name: string;
  code: string;
  state: SpanState;
  load?: string;
}

const STATE_TEXT: Record<SpanState, string> = {
  up: 'healthy',
  down: 'down',
  unknown: 'not scraped',
};

/**
 * The request path drawn as an arch bridge: the deck runs from the client to
 * PostgreSQL and every service on the path carries one arch. A service that
 * Prometheus reports down is drawn as a broken arch.
 */
export function Bridge({ spans }: { spans: BridgeSpan[] }) {
  const down = spans.filter((s) => s.state === 'down');
  return (
    <figure className="bridge">
      <div className="bridge-scroll">
        <ol
          className="bridge-deck"
          style={{ '--spans': spans.length } as CSSProperties}
          aria-label="Services on the request path"
        >
          <li className="abutment" aria-hidden="true">
            <span className="abutment-name">Client</span>
          </li>
          {spans.map((s) => (
            <li key={s.name} className={`arch ${s.state}`}>
              <span className="arch-load">{s.state === 'down' ? 'Down' : (s.load ?? '—')}</span>
              <span className="arch-body" aria-hidden="true" />
              <span className="arch-name">
                {s.name}
                <span className="visually-hidden">: {STATE_TEXT[s.state]}</span>
              </span>
              <span className="arch-code">{s.code}</span>
            </li>
          ))}
          <li className="abutment end" aria-hidden="true">
            <span className="abutment-name">PostgreSQL</span>
          </li>
        </ol>
      </div>
      <figcaption>
        {down.length === 0
          ? 'Every service on the request path is carrying load. Figures above the deck are requests per second over the last 5 minutes.'
          : `${down.map((s) => s.name).join(', ')} ${down.length === 1 ? 'is' : 'are'} down: requests that need ${down.length === 1 ? 'it' : 'them'} fail until ${down.length === 1 ? 'it recovers' : 'they recover'}.`}
      </figcaption>
    </figure>
  );
}

/** Request rate over a window, with its scale and time axis labelled. */
export function TrendChart({
  points,
  label,
  format,
  minutes,
}: {
  points: [number, number][];
  label: string;
  format: (v: number) => string;
  minutes: number;
}) {
  if (points.length < 2) {
    return <p className="chart-empty">No samples in the last {minutes} minutes yet.</p>;
  }
  const W = 600;
  const H = 120;
  const values = points.map((p) => p[1]);
  const max = Math.max(...values, Number.EPSILON);
  const t0 = points[0][0];
  const span = Math.max(points[points.length - 1][0] - t0, 1);
  const xy = points.map(
    ([t, v]) => `${(((t - t0) / span) * W).toFixed(1)},${(H - (v / max) * (H - 6)).toFixed(1)}`,
  );
  const latest = values[values.length - 1];
  return (
    <figure className="chart">
      <div className="chart-plot">
        <span className="chart-y top">{format(max)}</span>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${label}: peak ${format(max)}, latest ${format(latest)}`}
        >
          <line x1="0" y1="6" x2={W} y2="6" className="chart-grid" />
          <line x1="0" y1={H / 2} x2={W} y2={H / 2} className="chart-grid" />
          <polygon points={`0,${H} ${xy.join(' ')} ${W},${H}`} className="chart-area" />
          <polyline points={xy.join(' ')} className="chart-line" />
        </svg>
      </div>
      <figcaption className="chart-x">
        <span>{minutes} min ago</span>
        <span>{label}</span>
        <span>now</span>
      </figcaption>
    </figure>
  );
}
