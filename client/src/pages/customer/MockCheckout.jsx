import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, peso, useLoad } from '../../api.js';
import { ErrorText, Loading } from '../../components/ui.jsx';

// Shown only when no PayMongo test key is set in server/.env.
export default function MockCheckout() {
  const { id } = useParams();
  const nav = useNavigate();
  const state = useLoad(() => api('/jobs').then((d) => d.jobs.find((j) => String(j.id) === id)), [id]);
  const [method, setMethod] = useState('GCash');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pay = async () => {
    setBusy(true);
    try {
      await api(`/jobs/${id}/mock-pay`, { method: 'POST' });
      nav('/c/jobs');
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="stack-page narrow">
      <Loading state={state}>{(j) => !j ? <div className="note">Job not found.</div> : (
        <div className="card">
          <div className="pm"><b>Simulated checkout</b><span className="bdg sun">TEST · no real money</span></div>
          <div className="row"><span>Job #{j.id} · {j.title}</span><b className="nm">{peso(j.price)}</b></div>
          <label className="f"><span>Payment method</span>
            <select value={method} onChange={(e) => setMethod(e.target.value)}><option>GCash</option><option>Maya</option><option>Card</option></select>
          </label>
          <div className="mut sm">HandyHub holds this amount in escrow. {j.worker_name} is paid only after you approve the work, or automatically if you don't respond in time.</div>
          <div className="mut sm">Add a PayMongo test key to server/.env to use the real PayMongo test checkout instead.</div>
          <ErrorText>{error}</ErrorText>
          <div className="btns">
            <button className="btn pri" disabled={busy || j.status !== 'agreed'} onClick={pay}>Pay {peso(j.price)}</button>
            <button className="btn" onClick={() => nav('/c/jobs')}>Cancel</button>
          </div>
        </div>
      )}</Loading>
    </div>
  );
}
