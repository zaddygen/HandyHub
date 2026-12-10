import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';

// PayMongo sends the customer here after paying. We ask the server to confirm the payment.
export default function PaymentSuccess() {
  const [params] = useSearchParams();
  const jobId = params.get('job');
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    let tries = 0, stop = false;
    const check = async () => {
      try {
        const r = await api(`/jobs/${jobId}/confirm-payment`, { method: 'POST' });
        if (stop) return;
        if (r.status !== 'agreed') return setStatus('paid');
      } catch {
        if (!stop) return setStatus('error');
      }
      if (++tries < 6) setTimeout(check, 2500);
      else if (!stop) setStatus('pending');
    };
    check();
    return () => { stop = true; };
  }, [jobId]);

  return (
    <div className="stack-page narrow">
      <div className="card">
        {status === 'checking' && <><h2>Confirming your payment…</h2><div className="mut">This takes a few seconds.</div></>}
        {status === 'paid' && <><h2>Payment received</h2><div className="mut">Your money is held in escrow. The worker is paid only after you approve the job.</div></>}
        {status === 'pending' && <><h2>Still waiting for PayMongo</h2><div className="mut">Your job will update once PayMongo confirms the payment. Check My jobs in a minute.</div></>}
        {status === 'error' && <><h2>We couldn't check this payment</h2><div className="mut">Open My jobs to see the latest status.</div></>}
        <Link className="btn pri" to="/c/jobs">Go to My jobs</Link>
      </div>
    </div>
  );
}
