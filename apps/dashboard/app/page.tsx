import {
  gatewayHealth,
  gw,
  type ChainVerification,
  type Consent,
  type Purpose,
  type UsageRow,
} from '@/lib/gateway';
import { instant, range, scalar, type PromResult, type Sample } from '@/lib/prometheus';
import { fmtInt, fmtMs, fmtPct, fmtRate } from '@/lib/format';
import { Badge, Empty, GatewayProblem, PageHeader, Panel, Sparkline, Stat } from '@/components/ui';
import { gatewayUrl, prometheusUrl, setuKey } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Overview' };

const W = '5m';
const TOTAL = `sum(rate(setu_http_requests_total[${W}]))`;
const ERRORS = `sum(rate(setu_http_requests_total{status=~"5.."}[${W}]))`;

const q = {
  rate: TOTAL,
  p95: `histogram_quantile(0.95, sum by (le) (rate(setu_http_request_duration_seconds_bucket[${W}])))`,
  availability: `1 - (${ERRORS} or vector(0)) / ${TOTAL}`,
  up: 'up',
  svcRate: `sum by (service) (rate(setu_http_requests_total[${W}]))`,
  svcErr: `sum by (service) (rate(setu_http_requests_total{status=~"5.."}[${W}])) / sum by (service) (rate(setu_http_requests_total[${W}]))`,
  svcP95: `histogram_quantile(0.95, sum by (service, le) (rate(setu_http_request_duration_seconds_bucket[${W}])))`,
};

const bySvc = (r: PromResult<Sample[]>): Map<string, number> =>
  new Map(r.ok ? r.data.map((s) => [s.labels.service ?? '', s.value]) : []);

export default async function Overview() {
  const [
    health,
    purposes,
    consents,
    verify,
    usage,
    rate,
    p95,
    avail,
    up,
    svcRate,
    svcErr,
    svcP95,
    trend,
  ] = await Promise.all([
    gatewayHealth(),
    gw<{ purposes: Purpose[] }>('/purposes'),
    gw<{ consents: Consent[] }>('/consents'),
    gw<ChainVerification>('/audit/verify'),
    gw<{ usage: UsageRow[] }>('/metering/usage'),
    instant(q.rate),
    instant(q.p95),
    instant(q.availability),
    instant(q.up),
    instant(q.svcRate),
    instant(q.svcErr),
    instant(q.svcP95),
    range(q.rate, 3600, 60),
  ]);

  const promDown = !rate.ok;
  const availability = avail.ok ? scalar(avail.data) : undefined;
  const activeConsents = consents.ok
    ? consents.data.consents.filter((c) => c.status === 'active').length
    : undefined;
  const totalUsage = usage.ok ? usage.data.usage.reduce((n, u) => n + u.samples, 0) : undefined;

  const rates = bySvc(svcRate);
  const errs = bySvc(svcErr);
  const p95s = bySvc(svcP95);
  const services = [...rates.keys()].filter(Boolean).sort();
  const trendPoints = trend.ok && trend.data[0] ? trend.data[0].points.map((p) => p[1]) : [];

  const firstFailure = [purposes, consents, verify, usage].find((r) => !r.ok);

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="Project summary, platform health and service levels."
        actions={
          <Badge tone={health.up ? 'good' : 'bad'}>Gateway {health.up ? 'up' : 'down'}</Badge>
        }
      />

      <div className="stack">
        {firstFailure && !firstFailure.ok ? <GatewayProblem failure={firstFailure} /> : null}

        <div className="grid cols-4">
          <Stat
            label="Registered purposes"
            value={purposes.ok ? fmtInt(purposes.data.purposes.length) : '—'}
            hint="The vocabulary consent is checked against"
          />
          <Stat
            label="Active consents"
            value={fmtInt(activeConsents)}
            hint={
              consents.ok
                ? `${fmtInt(consents.data.consents.length)} artifacts in total`
                : undefined
            }
          />
          <Stat
            label="Audit chain"
            value={verify.ok ? (verify.data.intact ? 'Intact' : 'Broken') : '—'}
            tone={verify.ok ? (verify.data.intact ? 'good' : 'bad') : undefined}
            hint={verify.ok ? `${fmtInt(verify.data.checked)} records verified` : undefined}
          />
          <Stat
            label="Usage samples (30 d)"
            value={fmtInt(totalUsage)}
            hint={usage.ok ? `${fmtInt(usage.data.usage.length)} meters reporting` : undefined}
          />
        </div>

        <Panel
          title="Service levels"
          note={promDown ? undefined : `Last ${W} · Prometheus at ${prometheusUrl()}`}
        >
          {promDown ? (
            <div className="notice warn" role="status">
              <strong>Prometheus not reachable</strong>
              <p>
                {rate.ok ? '' : rate.message} Service levels will appear once Prometheus is scraping
                the platform. Set PROMETHEUS_URL if it runs elsewhere.
              </p>
            </div>
          ) : (
            <div className="stack">
              <div className="grid cols-3">
                <Stat label="Request rate" value={fmtRate(scalar(rate.data))} />
                <Stat label="p95 latency" value={fmtMs(p95.ok ? scalar(p95.data) : undefined)} />
                <Stat
                  label="Availability"
                  value={fmtPct(availability, 3)}
                  hint="1 − share of 5xx responses"
                  tone={
                    availability === undefined || Number.isNaN(availability)
                      ? undefined
                      : availability >= 0.99
                        ? 'good'
                        : 'bad'
                  }
                />
              </div>
              <div>
                <div className="muted small">Request rate, last hour</div>
                <Sparkline points={trendPoints} label="Request rate over the last hour" />
              </div>
              {services.length === 0 ? (
                <Empty title="No traffic recorded yet">
                  Make a request through the gateway and per-service numbers will show here.
                </Empty>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Service</th>
                        <th className="num">Rate</th>
                        <th className="num">p95</th>
                        <th className="num">5xx</th>
                      </tr>
                    </thead>
                    <tbody>
                      {services.map((s) => (
                        <tr key={s}>
                          <td>{s}</td>
                          <td className="num">{fmtRate(rates.get(s))}</td>
                          <td className="num">{fmtMs(p95s.get(s))}</td>
                          <td className="num">{fmtPct(errs.get(s) ?? 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Panel>

        <Panel title="Service health" note="Prometheus up{} per scrape target">
          {!up.ok ? (
            <div className="notice warn" role="status">
              <strong>Prometheus not reachable</strong>
              <p>
                Per-service health needs Prometheus. The gateway itself is checked directly below.
              </p>
            </div>
          ) : null}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Target</th>
                  <th>Instance</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>gateway</td>
                  <td className="mono">{gatewayUrl()}</td>
                  <td>
                    <span className={`dot ${health.up ? 'good' : 'bad'}`} />
                    {health.up ? `Healthy (${health.latencyMs} ms)` : 'Unreachable'}
                  </td>
                </tr>
                {up.ok
                  ? up.data
                      .filter((s) => !s.labels.instance?.startsWith('gateway:'))
                      .sort((a, b) =>
                        (a.labels.instance ?? '').localeCompare(b.labels.instance ?? ''),
                      )
                      .map((s) => (
                        <tr key={`${s.labels.job}-${s.labels.instance}`}>
                          <td>{s.labels.instance?.split(':')[0] ?? s.labels.job ?? 'unknown'}</td>
                          <td className="mono">
                            {s.labels.instance} · job {s.labels.job}
                          </td>
                          <td>
                            <span className={`dot ${s.value === 1 ? 'good' : 'bad'}`} />
                            {s.value === 1 ? 'Healthy' : 'Down'}
                          </td>
                        </tr>
                      ))
                  : null}
              </tbody>
            </table>
          </div>
        </Panel>

        <p className="muted small">
          Gateway {gatewayUrl()} · API key {setuKey() ? 'configured' : 'missing'} · the key stays on
          the server and is never sent to the browser.
        </p>
      </div>
    </>
  );
}
