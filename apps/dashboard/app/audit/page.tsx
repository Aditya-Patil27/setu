import Link from 'next/link';
import { gw, type AuditRecord, type ChainVerification } from '@/lib/gateway';
import { fmtDate, fmtInt, shortHash, shortId } from '@/lib/format';
import { Badge, Empty, GatewayProblem, PageHeader, Panel, Readings, Stat } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit' };

const ACTIONS = ['read', 'list', 'create', 'update', 'delete', 'infer'];
const OUTCOMES = ['permitted', 'denied'];
const PAGE = 25;

interface Search {
  action?: string;
  outcome?: string;
  purpose?: string;
  after?: string;
}

export default async function Audit({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;

  // Only values the audit service accepts are forwarded; anything else is dropped.
  const params = new URLSearchParams({ limit: String(PAGE) });
  if (sp.action && ACTIONS.includes(sp.action)) params.set('action', sp.action);
  if (sp.outcome && OUTCOMES.includes(sp.outcome)) params.set('outcome', sp.outcome);
  if (sp.purpose && /^[a-z][a-z0-9_]*$/.test(sp.purpose)) params.set('purpose', sp.purpose);
  if (sp.after && /^\d+$/.test(sp.after)) params.set('after', sp.after);

  const [records, verify] = await Promise.all([
    gw<{ records: AuditRecord[]; nextCursor?: number }>(`/audit/records?${params}`),
    gw<ChainVerification>('/audit/verify'),
  ]);

  const broken = new Set(verify.ok ? verify.data.breaks.map((b) => String(b.seq)) : []);

  const keep = new URLSearchParams();
  for (const k of ['action', 'outcome', 'purpose'] as const) if (sp[k]) keep.set(k, sp[k]);
  const next = (cursor: number) => {
    const p = new URLSearchParams(keep);
    p.set('after', String(cursor));
    return `/audit?${p}`;
  };

  return (
    <>
      <PageHeader
        title="Audit"
        subtitle="Every access to personal data, hash-chained so tampering is detectable."
      />

      <div className="stack">
        {verify.ok ? (
          <Readings>
            <Stat
              label="Chain integrity"
              value={verify.data.intact ? 'Intact' : 'Broken'}
              tone={verify.data.intact ? 'good' : 'bad'}
              hint={
                verify.data.intact
                  ? 'Every record links to the one before it'
                  : `${verify.data.breaks.length} break(s) found`
              }
            />
            <Stat
              label="Records verified"
              value={fmtInt(verify.data.checked)}
              hint="Recomputed from the first record on every load"
            />
            <Stat
              label="Head hash"
              value={verify.data.headHash ? shortHash(verify.data.headHash) : '—'}
              mono
              hint="Latest link in the chain"
            />
          </Readings>
        ) : (
          <GatewayProblem failure={verify} />
        )}

        {verify.ok && !verify.data.intact ? (
          <div className="notice error" role="alert">
            <strong>The audit chain has been altered.</strong>
            <ul>
              {verify.data.breaks.slice(0, 10).map((b) => (
                <li key={b.recordId} className="mono">
                  seq {b.seq}: {b.reason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Panel
          title="Access records"
          note="Oldest first, in chain order: each record carries the hash of the one before it"
        >
          <form method="get" className="filters">
            <label>
              Action
              <select name="action" defaultValue={sp.action ?? ''}>
                <option value="">Any</option>
                {ACTIONS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <label>
              Outcome
              <select name="outcome" defaultValue={sp.outcome ?? ''}>
                <option value="">Any</option>
                {OUTCOMES.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <label>
              Purpose
              <input name="purpose" defaultValue={sp.purpose ?? ''} placeholder="e.g. analytics" />
            </label>
            <button className="btn primary" type="submit">
              Apply
            </button>
            <Link className="btn" href="/audit">
              Reset
            </Link>
          </form>

          {!records.ok ? (
            <GatewayProblem failure={records} />
          ) : records.data.records.length === 0 ? (
            <Empty title="No audit records">
              {keep.size || sp.after
                ? 'Nothing matches these filters.'
                : 'Accesses to personal data will be recorded here.'}
            </Empty>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th className="chain-col">
                        <span className="visually-hidden">Chain link</span>
                      </th>
                      <th className="num">Seq</th>
                      <th>When</th>
                      <th>Actor</th>
                      <th>Purpose</th>
                      <th>Action</th>
                      <th>Resource</th>
                      <th>Fields</th>
                      <th>Outcome</th>
                      <th>Hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.data.records.map((r) => (
                      <tr
                        key={r.id}
                        className={broken.has(String(r.seq)) ? 'row-alert' : undefined}
                      >
                        <td
                          className={broken.has(String(r.seq)) ? 'chain-col broken' : 'chain-col'}
                          aria-hidden="true"
                        >
                          <span className="chain-node" />
                        </td>
                        <td className="num mono">{r.seq}</td>
                        <td className="nowrap">{fmtDate(r.createdAt)}</td>
                        <td className="mono" title={r.principalId}>
                          {shortId(r.principalId)}
                        </td>
                        <td className="mono">{r.purpose ?? '—'}</td>
                        <td>{r.action}</td>
                        <td className="mono">{r.resource}</td>
                        <td>
                          {r.fields.map((f) => (
                            <span key={f} className="chip">
                              {f}
                            </span>
                          ))}
                        </td>
                        <td>
                          <Badge tone={r.outcome === 'permitted' ? 'good' : 'bad'}>
                            {r.outcome}
                          </Badge>
                        </td>
                        <td className="mono" title={`prev ${r.prevHash}\nthis ${r.hash}`}>
                          {shortHash(r.hash)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pager">
                <span className="footnote">
                  Showing {records.data.records.length} record
                  {records.data.records.length === 1 ? '' : 's'}
                </span>
                {records.data.nextCursor !== undefined ? (
                  <Link className="btn" href={next(records.data.nextCursor)}>
                    Next page
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
