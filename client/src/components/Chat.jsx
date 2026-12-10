import { useCallback, useEffect, useRef, useState } from 'react';
import { api, peso, fmt, firstName } from '../api.js';
import { ErrorText } from './ui.jsx';

const POLL_MS = 8000;

const OFFER_STATUS = {
  open: ['Waiting for an answer', 'sun'],
  accepted: ['Accepted', ''],
  declined: ['Declined', 'red'],
  replaced: ['Replaced by a newer offer', ''],
};

// Chat between the customer and the worker on one job, including price offers.
// role: 'customer' | 'worker' | 'admin' (admins can read but not write).
export default function Chat({ job, role, onChange }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const seen = useRef(null);
  const end = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await api(`/jobs/${job.id}/messages`);
      setData(d);
      // Something new from the other side (a message, offer or answer): refresh the job too,
      // so the price, status and buttons are up to date.
      if (seen.current != null && d.messages.length !== seen.current) onChange?.();
      seen.current = d.messages.length;
    } catch (e) {
      setError(e.message);
    }
  }, [job.id, onChange]);

  useEffect(() => {
    load();
    if (role === 'admin') return undefined;
    const t = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load, role]);

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [data?.messages.length]);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/jobs/${job.id}/messages`, { method: 'POST', body: { body: text } });
      setText('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const name = { customer: job.customer_name, worker: firstName(job.worker_name) };
  if (!data) return <div className="chat"><div className="mut sm">{error || 'Loading chat…'}</div></div>;

  return (
    <div className="chat">
      <div className="chat-log" aria-live="polite">
        {data.messages.length === 0 && <div className="mut sm">No messages yet. Ask about the job or the price here.</div>}
        {data.messages.map((m) => {
          const mine = m.sender === role;
          if (m.kind === 'event') {
            return <div key={m.id} className="chat-event">{mine ? 'You' : name[m.sender]}: {m.body} · {fmt(m.created_at)}</div>;
          }
          return (
            <div key={m.id} className={`bubble${mine ? ' mine' : ''}${m.kind === 'offer' || m.kind === 'time' ? ' offer' : ''}`}>
              <div className="meta">{mine ? 'You' : name[m.sender]} · {fmt(m.created_at)}</div>
              {m.kind === 'offer' && <div><b>{m.sender === 'worker' ? 'Quote' : 'Offer'}: {peso(m.price)}</b></div>}
              {m.kind === 'time' && <div><b>Asked for more time: arrive by {fmt(m.proposed_at)}</b></div>}
              {(m.kind === 'offer' || m.kind === 'time') && (
                <span className={`bdg ${OFFER_STATUS[m.offer_status][1]}`}>{OFFER_STATUS[m.offer_status][0]}</span>
              )}
              {m.body && <div>{m.body}</div>}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {role !== 'admin' && (data.open
        ? <form className="chat-send" onSubmit={send}>
            <label className="f"><span className="sr">Message</span>
              <textarea rows="2" maxLength="1000" placeholder="Write a message…" value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) send(e); } }} />
            </label>
            <button className="btn pri" disabled={busy || !text.trim()}>Send</button>
          </form>
        : <div className="mut sm">The chat is closed for this job. It stays here for the record.</div>)}
      {role !== 'admin' && data.open && <div className="mut sm">Keep payment inside HandyHub. Money paid outside the app isn't protected by escrow.</div>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
