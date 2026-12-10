import { useState } from 'react';
import { api, peso, fmt, useLoad } from '../../api.js';
import { ErrorText, Loading, STATUS_LABEL, useToast } from '../../components/ui.jsx';
import Chat from '../../components/Chat.jsx';

export default function Appeals() {
  const state = useLoad(() => api('/admin/appeals'));
  const [toastNode, toast] = useToast();
  return (
    <div className="stack-page">
      <h1>Review appeals</h1>
      <div className="mut sm">Workers can appeal low reviews. Judge the review against the job itself: the photos, the chat and what was agreed. A bad review that is honest should stay.</div>
      <Loading state={state}>{(d) => d.appeals.length
        ? d.appeals.map((a) => <AppealCard key={a.id} a={a} done={state.reload} toast={toast} />)
        : <div className="empty">No appeals waiting.</div>}
      </Loading>
      {toastNode}
    </div>
  );
}

const stars = (n) => `${'★'.repeat(n)}${'☆'.repeat(5 - n)}`;
const one = (x) => (x == null ? '–' : x.toFixed(2));

const OUTCOMES = {
  kept: 'Review kept. It still counts.',
  not_counted: 'Review stays visible but no longer counts in the rating.',
  removed: 'Review removed from the profile and the rating.',
};

function AppealCard({ a, done, toast }) {
  const [note, setNote] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const decide = async (outcome) => {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/appeals/${a.id}/decide`, { method: 'POST', body: { outcome, note, customerNote } });
      toast(OUTCOMES[outcome]);
      done();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const photos = [[a.issue_photo, "Customer's photo"], [a.before_photo, `Before · ${a.before_at ? fmt(a.before_at) : ''}`], [a.after_photo, `After · ${a.after_at ? fmt(a.after_at) : ''}`]]
    .filter(([src]) => src);

  return (
    <div className="card">
      <div className="row">
        <span className="mut sm">Job #{a.job_id} · {a.customer_name} (Brgy. {a.customer_barangay}) reviewed {a.worker_name} · {a.trade}</span>
        <span className="bdg sun">Appealed {fmt(a.appealed_at)}</span>
      </div>
      <div className="row"><div className="nm">{a.title}</div><div className="nm">{peso(a.price)}</div></div>
      <div className="mut sm">
        Job status: {a.no_show ? 'Cancelled · worker didn’t come' : STATUS_LABEL[a.status]}
        {a.ruling && ` · dispute ruling: ${a.ruling === 'worker' ? 'worker in full' : a.ruling}`}
      </div>
      {photos.length > 0 && (
        <div className="ph three">
          {photos.map(([src, cap]) => <figure key={src} className="iss"><a href={src} target="_blank" rel="noreferrer"><img src={src} alt={cap} /></a><figcaption>{cap}</figcaption></figure>)}
        </div>
      )}

      <div className="info">
        <div><b className="starline">{stars(a.stars)}</b> <span className="mut sm">· {fmt(a.reviewed_at)}</span></div>
        {a.comment ? <div>“{a.comment}”</div> : <div className="mut sm">No comment, stars only.</div>}
      </div>
      <div className="info"><b>Worker's appeal:</b> {a.reason}</div>
      <div className="mut sm">{a.worker_name}'s rating: <b>{one(a.rating_now)}</b> now, <b>{one(a.rating_without)}</b> without this review. New-worker limits apply below 4.0.</div>

      <button className="btn self-start" aria-expanded={chatOpen} onClick={() => setChatOpen(!chatOpen)}>
        {chatOpen ? 'Hide chat' : 'Show chat between customer and worker'}
      </button>
      {chatOpen && <Chat job={{ id: a.job_id, customer_name: a.customer_name, worker_name: a.worker_name }} role="admin" />}

      <div className="card soft">
        <h3>Decision</h3>
        <label className="f"><span>Note to the worker (optional)</span>
          <textarea rows="2" maxLength="500" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The chat shows you arrived on time, so this review won't count." />
        </label>
        <label className="f"><span>Note to the customer (optional)</span>
          <textarea rows="2" maxLength="500" value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} placeholder="e.g. The chat shows the worker arrived at the agreed time." />
        </label>
        <div className="mut sm">{a.customer_name} is told the decision on their job card either way. They don't see your note to the worker.</div>
        <ErrorText>{error}</ErrorText>
        <div className="btns">
          <button className="btn" disabled={busy} onClick={() => decide('kept')}>Keep the review</button>
          <button className="btn pri" disabled={busy} onClick={() => decide('not_counted')}>Don't count it</button>
          <button className="btn warn" disabled={busy} onClick={() => decide('removed')}>Remove it (fake or abusive)</button>
        </div>
      </div>
    </div>
  );
}
