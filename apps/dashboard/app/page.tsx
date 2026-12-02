import {
  gatewayHealth,
  gw,
  type ChainVerification,
  type Consent,
  type Purpose,
  type UsageRow,
} from '@/lib/gateway';
import { instant, range, scalar, type PromResult, type Sample } from '@/lib/prometheus';
import { fmtInt, fmtMs, fmtPct, fmtRate, shortHash } from '@/lib/format';
import {
  Badge,
  Bridge,
  Empty,
  GatewayProblem,
  PageHeader,
  Panel,
  Readings,
  Stat,
  TrendChart,
  type BridgeSpan,
} from '@/components/ui';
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

// Services in request-path order, with their module numbers from the README.
const PATH: [string, string][] = [
  ['gateway', 'M1'],
  ['auth', 'M2'],
  ['consent', 'M3'],
  ['data', 'M4'],
  ['storage', 'M5'],
  ['functions', 'M6'],
  ['audit', 'M7'],
  ['metering', 'M7'],
  ['workflow', 'M9'],
  ['ai', 'M10'],
];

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
  const trendPoints = trend.ok && trend.data[0] ? trend.data[0].points : [];

  // Health per service: the gateway is checked directly, the rest come from up{}.
  const upBy = new Map<string, { value: number; instance: string }>(
    up.ok
      ? up.data.map((s) => [
          s.labels.instance?.split(':')[0] ?? s.labels.job ?? 'unknown',
          { value: s.value, instance: s.labels.instance ?? '' },
        ])
      : [],
  );
  const known = new Set(PATH.map(([n]) => n));
  const extra: [string, string][] = [...upBy.keys()]
    .filter((n) => !known.has(n))
    .sort()
    .map((n) => [n, '—']);
  const spans: (BridgeSpan & { instance: string })[] = [...PATH, ...extra]
    .filter(([n]) => n === 'gateway' || !up.ok || upBy.has(n))
    .map(([name, code]) => {
      const target = upBy.get(name);
      const state =
        name === 'gateway'
          ? health.up
            ? 'up'
            : 'down'
          : target
            ? target.value === 1
              ? 'up'
              : 'down'
            : 'unknown';
      const r = rates.get(name);
      return {
        name,
        code,
        state,
        load: r === undefined ? undefined : fmtRate(r),
        instance: name === 'gateway' ? gatewayUrl() : (target?.instance ?? '—'),
      };
    });

  const firstFailure = [purposes, consents, verify, usage].find((r) => !r.ok);
  const traffic = rate.ok ? scalar(rate.data) : undefined;
  const noTraffic = availability === undefined || Number.isNaN(availability);

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="Platform health along the request path, the state of consent and audit, and traffic."
        actions={
          <Badge tone={health.up ? 'good' : 'bad'}>
            Gateway {health.up ? `up · ${health.latencyMs} ms` : 'down'}
          </Badge>
        }
      />

      <div className="stack">
        {firstFailure && !firstFailure.ok ? <GatewayProblem failure={firstFailure} /> : null}
        {!up.ok ? (
          <div className="notice warn" role="status">
            <strong>Prometheus not reachable</strong>
            <p>
              {up.message} Only the gateway is checked directly; the other services show as not
              scraped. Set PROMETHEUS_URL if Prometheus runs elsewhere.
            </p>
          </div>
        ) : null}

        <Bridge spans={spans} />

        <div className="split">
          <Panel title="Data protection" note="From the gateway API">
            <Readings>
              <Stat
                label="Registered purposes"
                value={purposes.ok ? fmtInt(purposes.data.purposes.length) : '—'}
                hint="The vocabulary every consent is checked against"
              />
              <Stat
                label="Active consents"
                value={fmtInt(activeConsents)}
                hint={
                  consents.ok
                    ? `Of ${fmtInt(consents.data.consents.length)} artifacts granted`
                    : undefined
                }
              />
              <Stat
                label="Audit chain"
                value={verify.ok ? (verify.data.intact ? 'Intact' : 'Broken') : '—'}
                tone={verify.ok ? (verify.data.intact ? 'good' : 'bad') : undefined}
                hint={
                  verify.ok ? (
                    <>
                      {fmtInt(verify.data.checked)} records verified
                      {verify.data.headHash ? (
                        <>
                          {' · head '}
                          <span className="mono">{shortHash(verify.data.headHash)}</span>
                        </>
                      ) : null}
                    </>
                  ) : undefined
                }
              />
              <Stat
                label="Usage samples, 30 days"
                value={fmtInt(totalUsage)}
                hint={usage.ok ? `${fmtInt(usage.data.usage.length)} meters reporting` : undefined}
              />
            </Readings>
          </Panel>

          <Panel title="Traffic" note={promDown ? undefined : `Last ${W} · ${prometheusUrl()}`}>
            {promDown ? (
              <Empty title="No service levels without Prometheus">
                Request rate, latency and availability appear once Prometheus is scraping the
                platform.
              </Empty>
            ) : (
              <>
                <Readings>
                  <Stat label="Request rate" value={fmtRate(traffic)} />
                  <Stat label="p95 latency" value={fmtMs(p95.ok ? scalar(p95.data) : undefined)} />
                  <Stat
                    label="Availability"
                    value={noTraffic ? 'No traffic' : fmtPct(availability, 2)}
                    hint="Requests answered without a 5xx error"
                    tone={noTraffic ? undefined : (availability ?? 0) >= 0.99 ? 'good' : 'bad'}
                  />
                </Readings>
                <TrendChart
                  points={trendPoints}
                  label="Requests across all services"
                  format={fmtRate}
                  minutes={60}
                />
              </>
            )}
          </Panel>
        </div>

        <Panel title="Services" note="Health from Prometheus up{}; the gateway is checked directly">
          {spans.length === 0 ? (
            <Empty title="No scrape targets">Prometheus has no Setu targets configured.</Empty>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Module</th>
                    <th>Instance</th>
                    <th>State</th>
                    <th className="num">Rate</th>
                    <th className="num">p95</th>
                    <th className="num">5xx</th>
                  </tr>
                </thead>
                <tbody>
                  {spans.map((s) => (
                    <tr key={s.name} className={s.state === 'down' ? 'row-alert' : undefined}>
                      <td className="strong">{s.name}</td>
                      <td className="code">{s.code}</td>
                      <td className="mono">{s.instance}</td>
                      <td>
                        <Badge
                          tone={s.state === 'up' ? 'good' : s.state === 'down' ? 'bad' : 'neutral'}
                        >
                          {s.state === 'up'
                            ? 'Healthy'
                            : s.state === 'down'
                              ? 'Down'
                              : 'Not scraped'}
                        </Badge>
                      </td>
                      <td className="num">
                        {rates.has(s.name) ? fmtRate(rates.get(s.name)) : '—'}
                      </td>
                      <td className="num">{p95s.has(s.name) ? fmtMs(p95s.get(s.name)) : '—'}</td>
                      <td className="num">
                        {rates.has(s.name) ? fmtPct(errs.get(s.name) ?? 0) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <p className="footnote">
          Gateway {gatewayUrl()} · API key {setuKey() ? 'configured' : 'missing'}. The key stays on
          the server and is never sent to the browser.
        </p>
      </div>
    </>
  );
}
