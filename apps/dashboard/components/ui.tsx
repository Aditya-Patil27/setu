import type { ReactNode } from 'react';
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
        {subtitle ? <p className="muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  note,
  children,
}: {
  title?: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      {title ? (
        <div className="panel-head">
          <h2>{title}</h2>
          {note ? <span className="muted small">{note}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className={tone ? `stat-value ${tone}` : 'stat-value'}>{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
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
      {children ? <p className="muted">{children}</p> : null}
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
        <p className="small mono">
          {failure.status} {failure.code}
        </p>
      ) : null}
    </div>
  );
}

export function Sparkline({ points, label }: { points: number[]; label: string }) {
  const W = 320;
  const H = 56;
  if (points.length < 2)
    return <div className="spark-empty muted small">No data in the window</div>;
  const max = Math.max(...points, Number.EPSILON);
  const step = W / (points.length - 1);
  const xy = points.map(
    (p, i) => `${(i * step).toFixed(1)},${(H - 4 - (p / max) * (H - 8)).toFixed(1)}`,
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spark" role="img" aria-label={label}>
      <polyline points={`0,${H} ${xy.join(' ')} ${W},${H}`} className="spark-area" />
      <polyline points={xy.join(' ')} className="spark-line" />
    </svg>
  );
}
