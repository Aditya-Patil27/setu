import Link from 'next/link';
import { gw, type UsageRow } from '@/lib/gateway';
import { fmtDate, fmtInt } from '@/lib/format';
import { Empty, GatewayProblem, PageHeader, Panel, Readings, Stat } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Usage' };

const WINDOWS = [1, 7, 30] as const;

export default async function Usage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const { days } = await searchParams;
  const window = WINDOWS.find((d) => String(d) === days) ?? 30;
  const since = new Date(Date.now() - window * 86_400_000).toISOString();

  const usage = await gw<{ usage: UsageRow[] }>(
    `/metering/usage?since=${encodeURIComponent(since)}`,
  );

  const rows = usage.ok ? usage.data.usage : [];
  const services = new Set(rows.map((r) => r.service));
  const samples = rows.reduce((n, r) => n + r.samples, 0);

  return (
    <>
      <PageHeader
        title="Usage"
        subtitle="Metered activity rolled up per service and metric. Counts only, never personal data."
        actions={
          <span className="segmented" role="group" aria-label="Time window">
            {WINDOWS.map((d) => (
              <Link
                key={d}
                href={d === 30 ? '/usage' : `/usage?days=${d}`}
                aria-current={d === window ? 'true' : undefined}
              >
                {d === 1 ? '24 h' : `${d} d`}
              </Link>
            ))}
          </span>
        }
      />

      <div className="stack">
        {!usage.ok ? (
          <GatewayProblem failure={usage} />
        ) : (
          <>
            <Readings>
              <Stat
                label="Services reporting"
                value={fmtInt(services.size)}
                hint={window === 1 ? 'In the last 24 hours' : `In the last ${window} days`}
              />
              <Stat
                label="Meters"
                value={fmtInt(rows.length)}
                hint="Distinct service and metric pairs"
              />
              <Stat label="Samples" value={fmtInt(samples)} hint="Individual metered events" />
            </Readings>

            <Panel title="Usage by meter">
              {rows.length === 0 ? (
                <Empty title="No usage in this window">
                  Usage appears as services handle requests. Try a longer window.
                </Empty>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Service</th>
                        <th>Metric</th>
                        <th className="num">Total</th>
                        <th className="num">Samples</th>
                        <th>First</th>
                        <th>Last</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={`${r.service}/${r.metric}`}>
                          <td className="strong">{r.service}</td>
                          <td className="mono">{r.metric}</td>
                          <td className="num">{fmtInt(r.total)}</td>
                          <td className="num">{fmtInt(r.samples)}</td>
                          <td>{fmtDate(r.firstAt)}</td>
                          <td>{fmtDate(r.lastAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
