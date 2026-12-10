import { useState } from 'react';
import { api, peso, fmt, useLoad } from '../../api.js';
import { ErrorText, Loading, useToast } from '../../components/ui.jsx';
import Chat from '../../components/Chat.jsx';

const FILTERS = [
  ['mine', 'Mine', (j, me) => j.assigned_admin_id === me],
  ['open', 'Unassigned', (j) => j.assigned_admin_id == null],
  ['all', 'All', () => true],
];

export default function Disputes() {
  const state = useLoad(() => api('/admin/disputes'));
  const [toastNode, toast] = useToast();
  const [filter, setFilter] = useState('all');
  return (
    <div className="stack-page">
      <h1>Disputes</h1>
      <Loading state={state}>{(d) => {
        const test = FILTERS.find((f) => f[0] === filter)[2];
        const shown = d.disputes.filter((j) => test(j, d.me));
        return <>
          <div className="chips" role="group" aria-label="Show disputes">
            {FILTERS.map(([key, label, t]) => (
              <button key={key} className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label} ({d.disputes.filter((j) => t(j, d.me)).length})
              </button>
            ))}
          </div>
          {shown.length
            ? shown.map((j) => <DisputeCard key={j.id} j={j} me={d.me} rules={d.rules} reload={state.reload} toast={toast} />)
            : <div className="empty">{d.disputes.length ? 'Nothing here. Try another filter.' : 'No open disputes.'}</div>}
        </>;
      }}</Loading>
      {toastNode}
    </div>
  );
}

const stamp = (lat, lng, at) => (lat != null ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)} · ${fmt(at)}` : '');

// Who is handling this dispute, with a button to take it or let it go
function Assignment({ j, me, reload, toast }) {
  const [busy, setBusy] = useState(false);
  const assign = async (release) => {
    const holder = j.assigned_admin_name;
    if (!release && holder && j.assigned_admin_id !== me
      && !window.confirm(`${holder} is handling this dispute. Take it over?`)) return;
    setBusy(true);
    try {
      await api(`/admin/disputes/${j.id}/assign`, { method: 'POST', body: { release } });
      toast(release ? 'Dispute is back in the unassigned list.' : 'You are now handling this dispute.');
      reload();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (j.assigned_admin_id === me) {
    return <div className="btns"><span className="bdg sun">You're handling this</span><button className="btn" disabled={busy} onClick={() => assign(true)}>Let go</button></div>;
  }
  return (
    <div className="btns">
      <span className="bdg">{j.assigned_admin_name ? `Handled by ${j.assigned_admin_name}` : 'Unassigned'}</span>
      <button className="btn" disabled={busy} onClick={() => assign(false)}>{j.assigned_admin_name ? 'Take over' : 'I’ll handle this'}</button>
    </div>
  );
}

const AUDIENCE = { both: 'Customer and worker', customer: 'Customer only', worker: 'Worker only' };

// Ready-made messages; the admin can edit the text before sending.
const TEMPLATES = [
  ['Acknowledge', 'both', 'We received the report and the payment is frozen. An admin is checking the photos and the video, and we will post the decision here.'],
  ['Ask worker for their side', 'worker', 'The customer reported a problem with this job. Please use “Tell your side to the admin” and add an extra photo if you have one.'],
  ['Waiting for worker', 'customer', 'We are giving the worker a chance to explain their side before we decide. The payment stays frozen until then.'],
  ['Decision soon', 'both', 'We have reviewed the photos and the video. The decision will be posted within 24 hours.'],
];

function Messages({ j, reload, toast }) {
  const [audience, setAudience] = useState('both');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/disputes/${j.id}/messages`, { method: 'POST', body: { audience, body } });
      setBody('');
      toast(`Message sent to: ${AUDIENCE[audience].toLowerCase()}.`);
      reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card soft">
      <h3>Messages</h3>
      {j.messages.length
        ? <div className="msgs">{j.messages.map((m) => (
            <div key={m.id} className="msg">
              <div className="meta"><b>{m.admin_name}</b><span>· {fmt(m.created_at)}</span><span className="bdg">To: {AUDIENCE[m.audience]}</span></div>
              {m.body}
            </div>
          ))}</div>
        : <div className="mut sm">No messages yet. The customer and worker see messages on their job.</div>}
      <div className="chips" role="group" aria-label="Templates">
        {TEMPLATES.map(([label, aud, text]) => (
          <button key={label} className="chip" onClick={() => { setAudience(aud); setBody(text); }}>{label}</button>
        ))}
      </div>
      <div className="seg sm" role="group" aria-label="Send to">
        {Object.entries(AUDIENCE).map(([key, label]) => (
          <button key={key} aria-pressed={audience === key} onClick={() => setAudience(key)}>{label}</button>
        ))}
      </div>
      <label className="f"><span>Message</span>
        <textarea rows="3" maxLength="1000" value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="btn pri self-start" disabled={busy || !body.trim()} onClick={send}>{busy ? 'Sending…' : 'Send message'}</button>
    </div>
  );
}

function DisputeCard({ j, me, rules, reload: done, toast }) {
  const [share, setShare] = useState(50);
  const [chatOpen, setChatOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const decide = async (outcome) => {
    setBusy(true);
    setError('');
    try {
      const r = await api(`/admin/disputes/${j.id}/decide`, { method: 'POST', body: { outcome, workerShare: share } });
      let msg = `Done: ${peso(r.workerAmount)} to the worker, ${peso(r.refund)} refunded.`;
      if (r.customer?.restricted) msg += ' The customer reached the limit and bookings are paused.';
      else if (r.customer && r.customer.strikes >= rules.strikeWarn) msg += ' The customer is now on warning.';
      toast(msg);
      done();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="row">
        <span className="mut sm">Job #{j.id} · {j.customer_name} (Brgy. {j.customer_barangay}) vs {j.worker_name} · {j.trade}</span>
        <span className="bdg red">Reported {fmt(j.disputed_at)}</span>
      </div>
      <Assignment j={j} me={me} reload={done} toast={toast} />
      <div className="row"><div className="nm">{j.title}</div><div className="nm">{peso(j.price)}</div></div>
      {j.description && <div className="mut">{j.description}</div>}

      <div className="ph three">
        <figure className="iss"><a href={j.issue_photo} target="_blank" rel="noreferrer"><img src={j.issue_photo} alt="Customer's photo" /></a><figcaption>Customer's photo when booking</figcaption></figure>
        <figure className="iss"><a href={j.before_photo} target="_blank" rel="noreferrer"><img src={j.before_photo} alt="Before" /></a><figcaption>Before · {stamp(j.before_lat, j.before_lng, j.before_at)}</figcaption></figure>
        <figure className="iss"><a href={j.after_photo} target="_blank" rel="noreferrer"><img src={j.after_photo} alt="After" /></a><figcaption>After · {stamp(j.after_lat, j.after_lng, j.after_at)}</figcaption></figure>
      </div>

      <div className="info"><b>Complaint:</b> {j.reason}</div>
      <video className="vid" src={j.video_path} controls preload="metadata" />
      {j.worker_reply
        ? <div className="info"><b>Worker's reply:</b> {j.worker_reply}
            {j.worker_reply_photo && <figure className="iss mt"><img src={j.worker_reply_photo} alt="Worker's extra photo" /><figcaption>Worker's extra photo</figcaption></figure>}
          </div>
        : <div className="mut sm">The worker hasn't replied yet.</div>}

      <button className="btn self-start" aria-expanded={chatOpen} onClick={() => setChatOpen(!chatOpen)}>
        {chatOpen ? 'Hide chat' : 'Show chat between customer and worker'}
      </button>
      {chatOpen && <Chat job={j} role="admin" />}

      <Messages j={j} reload={done} toast={toast} />

      <div className="card soft">
        <h3>Decision</h3>
        <div className="mut sm">Judge against the agreed job and quote, not whether the customer likes the result. "Pay worker in full" counts as a rejected complaint for the customer ({j.customer_strikes} so far; warning at {rules.strikeWarn}, bookings paused at {rules.strikeLimit}).</div>
        <label className="f"><span>Worker's share when splitting: {share}% ({peso(Math.round((j.price * share) / 100))})</span>
          <input type="range" min="1" max="99" value={share} onChange={(e) => setShare(Number(e.target.value))} />
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="btns">
          <button className="btn pri" disabled={busy} onClick={() => decide('worker')}>Pay worker in full</button>
          <button className="btn" disabled={busy} onClick={() => decide('split')}>Split {share}/{100 - share}</button>
          <button className="btn warn" disabled={busy} onClick={() => decide('refund')}>Refund customer</button>
        </div>
      </div>
    </div>
  );
}
