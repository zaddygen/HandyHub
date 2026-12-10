import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api, useLoad, fmt } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { ErrorText, Loading, useToast } from '../../components/ui.jsx';
import { DemoClock } from '../../components/Deadline.jsx';

export default function Onboarding() {
  const { me, refresh } = useAuth();
  const state = useLoad(() => api('/onboarding'));
  const [toastNode, toast] = useToast();
  const [busy, setBusy] = useState(false);
  if (me.worker_status === 'verified') return <Navigate to="/w/jobs" replace />;

  // After a quiz result or re-applying, the account status may have changed.
  const reload = async () => { await refresh(); state.reload(); };
  const reapply = async () => {
    setBusy(true);
    try {
      await api('/onboarding/reapply', { method: 'POST' });
      toast('Application reopened. Your files are kept; take the new quiz.');
      await reload();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-page">
      <h1>Get verified</h1>
      <Loading state={state}>{(p) => {
        const ready = p.has_id && p.quiz_passed && p.past_photos >= p.rules.minPastPhotos;
        return <>
          {p.status === 'rejected' && (
            <div className="note">
              {p.rejected_reason === 'quiz'
                ? <>You scored {p.quiz_score}/{p.rules.quizTotal} on the skill quiz. You need {p.rules.quizPass} to pass, so your application was rejected automatically.</>
                : <>An admin did not approve your application.</>}
              {' '}When you apply again, your uploaded files are kept and you'll get a new set of quiz questions.
              {p.reapply_at && Date.now() < new Date(p.reapply_at).getTime()
                ? <div className="mt"><b>You can apply again from {fmt(p.reapply_at)}.</b></div>
                : <div className="mt"><button className="btn pri" disabled={busy} onClick={reapply}>Apply again</button></div>}
              {p.rules.demoTools && p.reapply_at && (
                <div className="mt">
                  <DemoClock endpoint="/onboarding/simulate" shift={p.sim_shift_hours} what="the re-apply wait"
                    rules={p.rules} onChange={state.reload} toast={toast} />
                </div>
              )}
            </div>
          )}
          <div className="card">
            <div className="mut">You can't take jobs until an admin approves you. New workers start with jobs up to ₱{p.rules.newWorkerCap.toLocaleString()}.</div>
            <ul className="chk">
              <li><b className={p.has_id ? 'y' : ''}>✓</b>Government ID</li>
              <li><b className={p.past_photos >= p.rules.minPastPhotos ? 'y' : ''}>✓</b>Past-work photos ({p.past_photos}/{p.rules.minPastPhotos})</li>
              <li><b className={p.quiz_passed ? 'y' : ''}>✓</b>{p.trade} skill quiz {p.quiz_passed ? `(${p.quiz_score}/${p.rules.quizTotal})` : `(${p.rules.quizTotal} questions, pass ${p.rules.quizPass})`}</li>
              <li><b className={p.has_cert ? 'y' : ''}>✓</b>TESDA certificate <span className="mut sm">(optional{p.cert_name ? ` · ${p.cert_name}` : ''}) · earns a “TESDA certified” badge once an admin checks it</span></li>
            </ul>
            {ready && p.status === 'pending' && <span className="bdg sun self-start">All done · waiting for admin review</span>}
          </div>
          {p.status === 'pending' && <>
            {(!p.has_id || !p.has_cert) && <DocsForm done={state.reload} toast={toast} p={p} />}
            {p.past_photos < p.rules.minPastPhotos && <PhotosForm done={state.reload} toast={toast} p={p} />}
            {!p.quiz_passed && <Quiz done={reload} toast={toast} />}
          </>}
        </>;
      }}</Loading>
      {toastNode}
    </div>
  );
}

function DocsForm({ p, done, toast }) {
  const [idDoc, setId] = useState(null);
  const [certDoc, setCert] = useState(null);
  const [certName, setName] = useState(p.cert_name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData();
    if (idDoc) form.append('idDoc', idDoc);
    if (certDoc) form.append('certDoc', certDoc);
    form.append('certName', certName);
    try {
      await api('/onboarding/docs', { method: 'POST', form });
      toast('Documents uploaded.');
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>{p.has_id ? 'TESDA certificate (optional)' : 'ID and certificate'}</h2>
      <div className="mut sm">Only HandyHub admins can see these files.</div>
      {!p.has_id && <label className="f"><span>Government ID (photo or PDF, required)</span><input type="file" accept="image/*,application/pdf" onChange={(e) => setId(e.target.files[0] || null)} /></label>}
      {!p.has_cert && <>
        <div className="mut sm">No TESDA certificate? You can still apply. If you have one, add it to get a “TESDA certified” badge that customers see.</div>
        <label className="f"><span>Certificate name (optional)</span><input value={certName} onChange={(e) => setName(e.target.value)} placeholder="e.g. TESDA NC II · Plumbing" /></label>
        <label className="f"><span>Certificate (photo or PDF, optional)</span><input type="file" accept="image/*,application/pdf" onChange={(e) => setCert(e.target.files[0] || null)} /></label>
      </>}
      <ErrorText>{error}</ErrorText>
      <button className="btn pri" disabled={busy}>{busy ? 'Uploading…' : 'Upload'}</button>
    </form>
  );
}

function PhotosForm({ p, done, toast }) {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData();
    files.forEach((f) => form.append('photos', f));
    try {
      await api('/onboarding/photos', { method: 'POST', form });
      toast('Photos uploaded.');
      setFiles([]);
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>Photos of your past work</h2>
      <div className="mut sm">Upload at least {p.rules.minPastPhotos} clear photos of repairs you've done.</div>
      <input type="file" accept="image/*" multiple onChange={(e) => setFiles([...e.target.files])} />
      <ErrorText>{error}</ErrorText>
      <button className="btn pri" disabled={busy || !files.length}>{busy ? 'Uploading…' : `Upload ${files.length || ''} photo(s)`}</button>
    </form>
  );
}

function Quiz({ done, toast }) {
  const state = useLoad(() => api('/onboarding/quiz'));
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Loading state={state}>{(q) => {
      const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const r = await api('/onboarding/quiz', { method: 'POST', body: { answers: q.questions.map((x) => answers[x.id] ?? null) } });
          toast(r.passed ? `Passed with ${r.score}/${r.total}.` : `You scored ${r.score}/${r.total}. The application was rejected.`);
          done();
        } catch (err) {
          setError(err.message);
          setBusy(false);
        }
      };
      return (
        <form className="card" onSubmit={submit}>
          <h2>{q.trade} skill quiz · pass {q.pass} of {q.questions.length}</h2>
          <div className="note sm">You get one try. With fewer than {q.pass} correct answers, your application is rejected automatically. You can apply again after {q.reapplyWaitHours} hours and get new questions.</div>
          {q.questions.map((x, i) => (
            <fieldset key={x.id} className="q">
              <legend>{i + 1}. {x.q}</legend>
              {x.choices.map((c, k) => (
                <label key={k} className="opt">
                  <input type="radio" name={`q${x.id}`} checked={answers[x.id] === k} onChange={() => setAnswers({ ...answers, [x.id]: k })} />{c}
                </label>
              ))}
            </fieldset>
          ))}
          <ErrorText>{error}</ErrorText>
          <button className="btn pri" disabled={busy || Object.keys(answers).length < q.questions.length}>{busy ? 'Checking…' : 'Submit answers'}</button>
        </form>
      );
    }}</Loading>
  );
}
