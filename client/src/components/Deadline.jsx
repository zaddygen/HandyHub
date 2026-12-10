import { useState } from 'react';
import { api, fmt } from '../api.js';
import { Modal, ErrorText } from './ui.jsx';

const HOUR = 3600e3;

// Date -> value for <input type="datetime-local"> in the phone's own time zone
const toInput = (d) => {
  const t = new Date(d);
  return new Date(t.getTime() - t.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
};

// Pick a new arrival deadline. The customer sets it directly; the worker sends it as a request.
export function DeadlineModal({ job, mode, busy, error, onClose, onSubmit }) {
  const win = job.arrive_window;
  const current = new Date(job.no_show_at);
  const min = mode === 'request' ? new Date(Math.max(current.getTime() + 15 * 60e3, new Date(win.min).getTime())) : new Date(win.min);
  const max = new Date(win.max);
  const clamp = (t) => new Date(Math.min(max.getTime(), Math.max(min.getTime(), t)));
  const [value, setValue] = useState(toInput(clamp(current.getTime() + HOUR)));
  const [note, setNote] = useState('');
  const quick = [
    ...(mode === 'set' ? [['1 hour earlier', -HOUR]] : []),
    ['+1 hour', HOUR], ['+2 hours', 2 * HOUR], ['+1 day', 24 * HOUR],
  ];

  return (
    <Modal title={mode === 'set' ? 'Change the arrival deadline' : 'Ask the customer for more time'} onClose={onClose}>
      <div className="mut sm">
        Current deadline: <b>{fmt(current)}</b>.{' '}
        {mode === 'set'
          ? 'If the worker hasn’t taken the BEFORE photo by then, you can cancel for a full refund.'
          : 'The deadline only changes if the customer accepts.'}
      </div>
      <div className="chips" role="group" aria-label="Quick choices">
        {quick.map(([label, ms]) => (
          <button key={label} className="chip" onClick={() => setValue(toInput(clamp(current.getTime() + ms)))}>{label}</button>
        ))}
      </div>
      <label className="f"><span>{mode === 'set' ? 'New deadline' : 'I can arrive by'}</span>
        <input type="datetime-local" min={toInput(min)} max={toInput(max)} value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <div className="mut sm">Allowed: {fmt(min)} to {fmt(max)}.</div>
      {mode === 'request' && (
        <label className="f"><span>Reason (optional)</span>
          <input maxLength="300" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Waiting for a part, can come this afternoon" />
        </label>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" disabled={busy || !value} onClick={() => onSubmit(new Date(value).toISOString(), note)}>
          {mode === 'set' ? 'Save deadline' : 'Send request'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

// Development only: move a clock to see what happens later.
// On a job (no-show, auto-release): <DemoClock job={j} …/>. Elsewhere pass endpoint, shift and what, e.g.
// the re-apply wait on the Get verified page.
export function DemoClock({ job, endpoint, shift: shiftProp, what = 'this job', rules, onChange, toast }) {
  const [busy, setBusy] = useState(false);
  const shift = Number(job ? job.sim_shift_hours : shiftProp) || 0;
  const url = endpoint || `/jobs/${job.id}/simulate`;
  const back = rules.simBackMaxHours, fwd = rules.simForwardMaxHours;
  const move = async (body, label) => {
    setBusy(true);
    try {
      await api(url, { method: 'POST', body });
      toast?.(label);
      onChange();
    } catch (e) {
      toast?.(e.message);
    } finally {
      setBusy(false);
    }
  };
  const steps = [[-1, '−1 hour'], [1, '+1 hour'], [4, '+4 hours'], [24, '+1 day']];
  const label = shift === 0 ? 'real time' : `${shift > 0 ? '+' : '−'}${Math.abs(shift)} h`;

  return (
    <div className="demo">
      <div className="sm"><b>Demo clock</b> · {what} is at <b>{label}</b> <span className="mut">(limit −{back} h to +{fwd / 24} days)</span></div>
      <div className="btns">
        {steps.map(([h, text]) => (
          <button key={h} className="chip" disabled={busy || shift + h < -back || shift + h > fwd}
            onClick={() => move({ hours: h }, `Moved the clock ${text}.`)}>{text}</button>
        ))}
        <button className="chip" disabled={busy || shift === 0} onClick={() => move({ reset: true }, 'Back to real time.')}>Reset</button>
      </div>
    </div>
  );
}
