import Link from 'next/link';
import { gw, type Consent, type Purpose } from '@/lib/gateway';
import { fmtDate, shortId } from '@/lib/format';
import { Badge, Empty, GatewayProblem, PageHeader, Panel } from '@/components/ui';
import { ConfirmButton } from '@/components/ConfirmButton';
import { revokeConsent } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Consents' };

const FILTERS = ['all', 'active', 'revoked'] as const;

function effectiveStatus(c: Consent): 'active' | 'revoked' | 'expired' {
  if (c.status !== 'active') return 'revoked';
  if (c.expiresAt && new Date(c.expiresAt) <= new Date()) return 'expired';
  return 'active';
}

export default async function Consents({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; result?: string; reason?: string }>;
}) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f === sp.status) ?? 'all';

  const [consents, purposes] = await Promise.all([
    gw<{ consents: Consent[] }>('/consents'),
    gw<{ purposes: Purpose[] }>('/purposes'),
  ]);

  const rows = consents.ok
    ? consents.data.consents.filter((c) => {
        const s = effectiveStatus(c);
        return filter === 'all' || (filter === 'active' ? s === 'active' : s !== 'active');
      })
    : [];

  return (
    <>
      <PageHeader
        title="Consents"
        subtitle="Purposes registered for this project and the consent artifacts granted under them."
      />

      <div className="stack">
        {sp.result === 'revoked' ? (
          <div className="notice ok" role="status">
            <strong>Consent revoked.</strong>
            <p>Reads under that purpose now stop returning the fields it covered.</p>
          </div>
        ) : null}
        {sp.result === 'failed' ? (
          <div className="notice error" role="alert">
            <strong>Could not revoke that consent.</strong>
            <p>
              {sp.reason === 'http'
                ? 'It may already be revoked, or belong to another project.'
                : 'The gateway could not be reached, or no API key is configured.'}
            </p>
          </div>
        ) : null}

        <Panel title="Purposes" note="The vocabulary consent is evaluated against">
          {!purposes.ok ? (
            <GatewayProblem failure={purposes} />
          ) : purposes.data.purposes.length === 0 ? (
            <Empty title="No purposes registered">
              Register one with POST /v1/purposes, or run the seed script.
            </Empty>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Purpose</th>
                    <th>Description</th>
                    <th>Legal basis</th>
                    <th>Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {purposes.data.purposes.map((p) => (
                    <tr key={p.id}>
                      <td className="mono strong">{p.name}</td>
                      <td>{p.description || <span className="muted">—</span>}</td>
                      <td>{p.legalBasis}</td>
                      <td>{fmtDate(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="Consent artifacts"
          note={
            <span className="segmented" role="group" aria-label="Filter by status">
              {FILTERS.map((f) => (
                <Link
                  key={f}
                  href={f === 'all' ? '/consents' : `/consents?status=${f}`}
                  aria-current={f === filter ? 'true' : undefined}
                >
                  {f[0].toUpperCase() + f.slice(1)}
                </Link>
              ))}
            </span>
          }
        >
          {!consents.ok ? (
            <GatewayProblem failure={consents} />
          ) : rows.length === 0 ? (
            <Empty title="No consent artifacts">
              {filter === 'all'
                ? 'Nothing has been granted yet.'
                : `Nothing is ${filter} in this project.`}
            </Empty>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Principal</th>
                    <th>Purpose</th>
                    <th>Fields</th>
                    <th>Granted</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const s = effectiveStatus(c);
                    return (
                      <tr key={c.id} className={s === 'active' ? undefined : 'row-retired'}>
                        <td className="mono" title={c.principalId}>
                          {shortId(c.principalId)}
                        </td>
                        <td className="mono">{c.purpose}</td>
                        <td>
                          {c.fields.map((f) => (
                            <span key={f} className="chip">
                              {f}
                            </span>
                          ))}
                        </td>
                        <td>{fmtDate(c.grantedAt)}</td>
                        <td>{fmtDate(c.expiresAt)}</td>
                        <td>
                          <Badge
                            tone={s === 'active' ? 'good' : s === 'expired' ? 'warn' : 'neutral'}
                          >
                            {s}
                          </Badge>
                          {c.revokedAt ? (
                            <div className="cell-sub">{fmtDate(c.revokedAt)}</div>
                          ) : null}
                        </td>
                        <td>
                          {c.status === 'active' ? (
                            <form action={revokeConsent}>
                              <input type="hidden" name="id" value={c.id} />
                              <ConfirmButton message="Revoke this consent? The principal's data under this purpose will stop being readable.">
                                Revoke
                              </ConfirmButton>
                            </form>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
