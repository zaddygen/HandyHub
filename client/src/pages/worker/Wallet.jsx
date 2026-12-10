import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api, peso, fmt, useLoad } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Loading, Modal, ErrorText, useToast } from '../../components/ui.jsx';
import { ReviewList, UpheldList, NoShows } from '../../components/WorkerRecord.jsx';

export default function Wallet() {
  const { me } = useAuth();
  const state = useLoad(() => api('/me/wallet'));
  const [appealing, setAppealing] = useState(null); // the review being appealed
  const [toastNode, toast] = useToast();
  if (me.worker_status !== 'verified') return <Navigate to="/w/onboarding" replace />;

  return (
    <div className="stack-page">
      <h1>Wallet and badges</h1>
      <Loading state={state}>{(w) => <>
        <div className="card">
          <div className="mut">Wallet balance</div>
          <div className="big">{peso(w.wallet_balance)}</div>
          <div className="mut sm">Money lands here only after the customer approves, or when the approval time runs out with no complaint.</div>
        </div>

        <div className="card">
          <h2>Job size limit</h2>
          {w.is_new ? <>
            <span className="bdg red self-start">Up to {peso(w.rules.newWorkerCap)} per job</span>
            <div className="mut sm">Finish {Math.max(0, w.rules.newWorkerMinJobs - w.jobs_done)} more job(s) and keep a {w.rules.newWorkerMinRating.toFixed(1)}+ rating to lift the limit.</div>
          </> : <span className="bdg self-start">Limit lifted ✓</span>}
          <div className="sm">{w.review_count ? `★ ${w.rating.toFixed(1)} from ${w.review_count} reviews` : 'No reviews yet'} · {w.jobs_done} jobs done</div>
          {w.half_weight_reviews > 0 && <div className="mut sm">{w.half_weight_reviews} review(s) count half because the admin ruled your work was done correctly.</div>}
        </div>

        <CertCard w={w} done={state.reload} toast={toast} />

        <div className="card">
          <h2>Barangay trust</h2>
          {w.barangays.length === 0 && <div className="mut sm">Finish jobs to start earning trust badges.</div>}
          {w.barangays.map((b) => (
            <div key={b.barangay} className="row sm">
              <span>Brgy. {b.barangay}</span>
              <span>{b.hires} households · {b.vouches}/{w.rules.trustVouches} vouches {b.trusted && <span className="bdg sun">★ Trusted Neighbor</span>}</span>
            </div>
          ))}
        </div>

        <div className="card">
          <h2>Your reviews</h2>
          <div className="mut sm">
            Customers see these on your profile. Names are hidden on both sides.
            You can appeal a review with {w.rules.appealMaxStars} stars or fewer within {w.rules.appealDays} days; an admin decides.
          </div>
          <NoShows n={w.no_shows} />
          <ReviewList reviews={w.reviews} appeal={{ rules: w.rules, onAppeal: setAppealing }} />
        </div>

        <div className="card">
          <h2>Complaints upheld by admin</h2>
          <div className="mut sm">Jobs where the admin agreed with the customer. These also show on your profile.</div>
          <UpheldList upheld={w.upheld} />
        </div>

        <div className="card">
          <h2>Payouts</h2>
          {w.payouts.length === 0 && <div className="mut sm">No payouts yet.</div>}
          {w.payouts.map((p, i) => (
            <div key={i} className="row sm"><span>Job #{p.job_id} · {p.note} · {fmt(p.created_at)}</span><b>{peso(p.amount)}</b></div>
          ))}
        </div>
      </>}</Loading>
      {appealing && <AppealModal review={appealing} onClose={() => setAppealing(null)}
        onDone={() => { setAppealing(null); toast('Appeal sent. An admin will review it.'); state.reload(); }} />}
      {toastNode}
    </div>
  );
}

// Optional TESDA certificate: upload → admin checks → "TESDA certified" badge on the profile
function CertCard({ w, done, toast }) {
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const upload = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData();
    if (file) form.append('certDoc', file);
    form.append('certName', name);
    try {
      await api('/onboarding/cert', { method: 'POST', form });
      toast('Certificate sent. An admin will check it.');
      setFile(null);
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <h2>TESDA certificate</h2>
      {w.cert_status === 'verified' && <><span className="bdg sun self-start">✓ TESDA certified</span><div className="mut sm">{w.cert_name}. Customers see this badge on your profile.</div></>}
      {w.cert_status === 'pending' && <div className="mut sm">{w.cert_name}: waiting for an admin to check it. The badge appears once it's approved.</div>}
      {(!w.cert_status || w.cert_status === 'rejected') && (
        <form className="adm-form" onSubmit={upload}>
          {w.cert_status === 'rejected'
            ? <div className="note sm">The admin couldn't accept your last certificate. Upload a clear photo or PDF of a valid one.</div>
            : <div className="mut sm">Optional. Have a TESDA certificate? Upload it to get a “TESDA certified” badge that customers see. Only admins can open the file.</div>}
          <label className="f"><span>Certificate name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. TESDA NC II · Plumbing" /></label>
          <label className="f"><span>Certificate (photo or PDF)</span><input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files[0] || null)} /></label>
          <ErrorText>{error}</ErrorText>
          <button className="btn pri self-start" disabled={busy || !file || !name.trim()}>{busy ? 'Uploading…' : 'Send for checking'}</button>
        </form>
      )}
    </div>
  );
}

function AppealModal({ review, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/me/reviews/${review.id}/appeal`, { method: 'POST', body: { reason } });
      onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal title={`Appeal a ${review.stars}-star review`} onClose={onClose}>
      {review.comment && <div className="info">“{review.comment}”</div>}
      <div className="mut sm">
        An admin will compare your reason with the job: the photos, the chat and the price you agreed on.
        If they agree, the review no longer counts in your rating, or is removed if it's fake or abusive.
        Until then, it still counts. You can appeal each review once.
      </div>
      <label className="f"><span>Why is this review unfair?</span>
        <textarea rows="4" maxLength="1000" value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. We agreed on 2 PM in the chat and I arrived at 2:10. The job is finished and working." />
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" disabled={busy || reason.trim().length < 10} onClick={submit}>{busy ? 'Sending…' : 'Send appeal'}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
