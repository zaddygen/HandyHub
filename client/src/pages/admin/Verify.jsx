import { useState } from 'react';
import { api, useLoad, fmt } from '../../api.js';
import { ErrorText, Loading, useToast } from '../../components/ui.jsx';

export default function Verify() {
  const state = useLoad(() => api('/admin/pending-workers'));
  const [toastNode, toast] = useToast();
  return (
    <div className="stack-page">
      <h1>Verify workers</h1>
      <Loading state={state}>{(d) => <>
        {d.workers.length
          ? d.workers.map((w) => <WorkerCard key={w.id} w={w} rules={d.rules} done={state.reload} toast={toast} />)
          : <div className="empty">No workers waiting for verification.</div>}
        {d.certificates.length > 0 && <>
          <h2>TESDA certificates to check</h2>
          <div className="mut sm">From workers who are already verified. Approving gives them the “TESDA certified” badge.</div>
          {d.certificates.map((w) => <CertCheck key={w.id} w={w} done={state.reload} toast={toast} />)}
        </>}
      </>}</Loading>
      {toastNode}
    </div>
  );
}

function CertCheck({ w, done, toast }) {
  const [busy, setBusy] = useState(false);
  const decide = async (valid) => {
    setBusy(true);
    try {
      await api(`/admin/workers/${w.id}/cert`, { method: 'POST', body: { valid } });
      toast(valid ? `${w.name} now has the TESDA certified badge.` : `${w.name}'s certificate was not accepted.`);
      done();
    } catch (e) {
      toast(e.message);
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <div className="row"><div><div className="nm">{w.name}</div><div className="mut">{w.trade} · Brgy. {w.barangay} · {w.email}</div></div></div>
      <div>{w.cert_name} · <a href={`/api/admin/files/${w.cert_doc}`} target="_blank" rel="noreferrer">Open certificate</a></div>
      <div className="btns">
        <button className="btn pri" disabled={busy} onClick={() => decide(true)}>Genuine · give badge</button>
        <button className="btn warn" disabled={busy} onClick={() => decide(false)}>Not valid</button>
      </div>
    </div>
  );
}

function WorkerCard({ w, rules, done, toast }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (what, certValid) => {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/workers/${w.id}/${what}`, { method: 'POST', body: { certValid } });
      toast(what === 'approve'
        ? `${w.name} is verified${w.cert_doc ? (certValid ? ' with the TESDA certified badge' : ' without the TESDA badge') : ''}.`
        : `${w.name}'s application was rejected.`);
      done();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  const quizOk = (w.quiz_score ?? 0) >= rules.quizPass;
  return (
    <div className="card">
      <div className="row"><div><div className="nm">{w.name}</div><div className="mut">{w.trade} · Brgy. {w.barangay} · {w.email}</div></div><span className="mut sm">Signed up {fmt(w.created_at)}</span></div>
      <ul className="chk sm">
        <li><b className={w.id_doc ? 'y' : ''}>✓</b>Government ID {w.id_doc && <a href={`/api/admin/files/${w.id_doc}`} target="_blank" rel="noreferrer">Open</a>}</li>
        <li><b className={quizOk ? 'y' : ''}>✓</b>{w.trade} skill quiz {w.quiz_score != null ? `${w.quiz_score} correct` : 'not taken'}</li>
        <li><b className={w.photos.length >= rules.minPastPhotos ? 'y' : ''}>✓</b>{w.photos.length} past-work photos</li>
      </ul>
      {w.photos.length > 0 && <div className="thumbs">{w.photos.map((p, i) => <a key={i} href={p} target="_blank" rel="noreferrer"><img src={p} alt={`Past work ${i + 1}`} /></a>)}</div>}
      <div className="info sm">
        {w.cert_doc
          ? <>TESDA certificate (optional): <b>{w.cert_name || 'no name given'}</b> · <a href={`/api/admin/files/${w.cert_doc}`} target="_blank" rel="noreferrer">Open</a>. If it's genuine, approve with the badge.</>
          : 'No TESDA certificate uploaded. That is fine: it is optional and only adds a badge.'}
      </div>
      <div className="mut sm">Check that the name on the ID matches the account.</div>
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        {w.cert_doc ? <>
          <button className="btn pri" disabled={busy || !w.ready} onClick={() => decide('approve', true)}>Approve with TESDA badge</button>
          <button className="btn" disabled={busy || !w.ready} onClick={() => decide('approve', false)}>Approve, certificate not valid</button>
        </> : <button className="btn pri" disabled={busy || !w.ready} onClick={() => decide('approve', false)}>Approve · start at ₱1,500 limit</button>}
        <button className="btn warn" disabled={busy} onClick={() => decide('reject')}>Reject</button>
      </div>
      {!w.ready && <div className="mut sm">Can't approve until every item above is done.</div>}
    </div>
  );
}
