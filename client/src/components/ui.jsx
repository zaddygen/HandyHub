import { useCallback, useEffect, useRef, useState } from 'react';

// Small pop-up message: const [toastNode, toast] = useToast(); toast('Saved');
export function useToast() {
  const [msg, setMsg] = useState('');
  const timer = useRef(null);
  const show = useCallback((m) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 3500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [msg ? <div className="toast" role="status">{msg}</div> : null, show];
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="mod" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="box" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function ErrorText({ children }) {
  return children ? <div className="err" role="alert">{children}</div> : null;
}

export function Loading({ state, children }) {
  if (state.loading && !state.data) return <div className="empty">Loading…</div>;
  if (state.error) return <div className="note">{state.error}</div>;
  return children(state.data);
}

const STEP = { requested: 0, quoted: 0, declined: 0, agreed: 1, escrow: 2, working: 3, review: 4, disputed: 4, released: 5, refunded: 5, split: 5 };

export function Steps({ status }) {
  const done = STEP[status] ?? 0;
  return (
    <div>
      <div className={`steps${status === 'disputed' ? ' frz' : ''}`}>
        {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= done ? 'on' : ''} />)}
      </div>
      <div className="slbl"><span>Contract</span><span>Escrow</span><span>Before</span><span>After</span><span>Payout</span></div>
    </div>
  );
}

export const STATUS_LABEL = {
  requested: 'Waiting for quote', quoted: 'Quote received', agreed: 'Agreed · awaiting payment',
  escrow: 'Paid · held in escrow', working: 'In progress', review: 'Awaiting approval',
  disputed: 'Disputed · payment frozen', released: 'Paid to worker', refunded: 'Refunded to customer',
  split: 'Split by admin', declined: 'Declined',
};

// Live countdown to the automatic release
export function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return <span className="cd">Releasing to the worker…</span>;
  const h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3);
  return <span className="cd">{h}h {m}m left to approve or report</span>;
}

// File input with a preview of the chosen photo
export function PhotoInput({ label, onChange, file, capture = true }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) { setUrl(''); return undefined; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="f">
      <span>{label}</span>
      <input type="file" accept="image/*" {...(capture ? { capture: 'environment' } : {})} onChange={(e) => onChange(e.target.files[0] || null)} />
      {url && <img className="pv" src={url} alt="Preview" />}
    </div>
  );
}
