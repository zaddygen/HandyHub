import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorText, useToast } from '../components/ui.jsx';
import Avatar from '../components/Avatar.jsx';
import Camera from '../components/Camera.jsx';
import ChangePassword from '../components/ChangePassword.jsx';

// Customers and workers: change barangay and profile picture.
export default function Profile() {
  const { me, meta, reloadMeta, refresh } = useAuth();
  const [toastNode, toast] = useToast();
  useEffect(() => { reloadMeta(); }, [reloadMeta]);

  return (
    <div className="stack-page narrow">
      <h1>Profile</h1>
      <PhotoCard me={me} refresh={refresh} toast={toast} />
      <BarangayCard me={me} meta={meta} refresh={refresh} toast={toast} />
      <ChangePassword toast={toast} />
      <div className="card">
        <h2>Account</h2>
        <div className="sm"><b>{me.name}</b></div>
        <div className="mut sm">{me.email}</div>
        {me.role === 'worker' && <div className="mut sm">Your name matches your verified ID, so it can't be changed here.</div>}
      </div>
      {toastNode}
    </div>
  );
}

function PhotoCard({ me, refresh, toast }) {
  const [file, setFile] = useState(null);
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const run = async (fn, message) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setFile(null);
      await refresh();
      toast(message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const upload = () => {
    const form = new FormData();
    form.append('photo', file);
    return run(() => api('/me/photo', { method: 'POST', form }), 'Profile picture saved.');
  };

  return (
    <div className="card">
      <h2>Profile picture</h2>
      <div className="row" style={{ justifyContent: 'flex-start', gap: 16 }}>
        <Avatar name={me.name} photo={preview || me.photo} size={96} />
        <div className="mut sm" style={{ flex: 1, minWidth: 180 }}>
          {me.role === 'worker'
            ? 'Use a clear photo of your face. Customers see it in search, on your profile and on their job, so they know who is coming to their door.'
            : 'Use a clear photo of yourself. Only workers you book see it, on that job. It never appears with your reviews.'}
        </div>
      </div>
      <div className="btns">
        <button className="btn" disabled={busy} onClick={() => setCamera(true)}>Take a photo with the camera</button>
      </div>
      <label className="f"><span>Or choose one from your phone</span>
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files[0] || null)} />
      </label>
      {file && <div className="mut sm">Preview above. Tap “Save photo” to use it.</div>}
      {camera && (
        <Camera title="Profile picture · live camera" facing="user" gps={false} onClose={() => setCamera(false)}
          onCapture={async (blob) => { setFile(new File([blob], 'selfie.jpg', { type: 'image/jpeg' })); setCamera(false); }} />
      )}
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" disabled={busy || !file} onClick={upload}>{busy ? 'Saving…' : 'Save photo'}</button>
        {file && <button className="btn" disabled={busy} onClick={() => setFile(null)}>Cancel</button>}
        {me.photo && !file && (
          <button className="btn warn" disabled={busy} onClick={() => run(() => api('/me/photo', { method: 'DELETE' }), 'Profile picture removed.')}>Remove photo</button>
        )}
      </div>
    </div>
  );
}

function BarangayCard({ me, meta, refresh, toast }) {
  const [barangay, setBarangay] = useState(me.barangay || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/me/profile', { method: 'PATCH', body: { barangay } });
      await refresh();
      toast(`Barangay changed to ${barangay}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>Barangay</h2>
      <label className="f"><span>Your barangay{meta.city ? ` (${meta.city})` : ''}</span>
        <select value={barangay} onChange={(e) => setBarangay(e.target.value)} required>
          <option value="">Choose your barangay</option>
          {meta.barangays.map((b) => <option key={b}>{b}</option>)}
        </select>
      </label>
      <div className="mut sm">
        {me.role === 'worker'
          ? 'Customers see this as where you are based. Trust badges you earned stay with the barangay where the job was done.'
          : 'Workers see this on your jobs. Reviews and vouches you already gave stay with the barangay you were in then.'}
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn pri self-start" disabled={busy || !barangay || barangay === me.barangay}>{busy ? 'Saving…' : 'Save barangay'}</button>
    </form>
  );
}
