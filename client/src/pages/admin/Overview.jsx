import { api, peso, fmt, useLoad } from '../../api.js';
import { Loading, STATUS_LABEL } from '../../components/ui.jsx';

const KIND = { payment_in: 'Payment in', release: 'Paid to worker', refund: 'Refund' };

export default function Overview() {
  const state = useLoad(() => api('/admin/overview'));
  return (
    <div className="stack-page wide">
      <h1>Overview</h1>
      <Loading state={state}>{(d) => <>
        <div className="tot">
          <div><div className="mut sm">Held in escrow</div><div className="big">{peso(d.money.held)}</div></div>
          <div><div className="mut sm">Released to workers</div><div className="big">{peso(d.money.released)}</div></div>
          <div><div className="mut sm">Refunded</div><div className="big">{peso(d.money.refunded)}</div></div>
        </div>
        <div className="grid2">
          <div className="card"><h2>Jobs</h2>{d.jobs.map((s) => <div key={s.status} className="row"><span>{STATUS_LABEL[s.status]}</span><b>{s.n}</b></div>)}</div>
          <div className="card"><h2>Workers</h2>{d.workers.map((s) => <div key={s.status} className="row"><span className="cap">{s.status}</span><b>{s.n}</b></div>)}</div>
        </div>
        <div className="card">
          <h2>Escrow ledger</h2>
          <table className="stack">
            <thead><tr><th>Time</th><th>Job</th><th>Entry</th><th className="n">Amount</th></tr></thead>
            <tbody>
              {d.ledger.map((e) => (
                <tr key={e.id}>
                  <td data-l="Time">{fmt(e.created_at)}</td>
                  <td data-l="Job">#{e.job_id}</td>
                  <td data-l="Entry">{KIND[e.kind]} · {e.note}</td>
                  <td data-l="Amount" className={`n ${e.kind}`}>{e.kind === 'payment_in' ? '+' : '−'}{peso(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}</Loading>
    </div>
  );
}
