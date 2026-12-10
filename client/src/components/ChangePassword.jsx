import { useState } from 'react';
import { api } from '../api.js';
import { ErrorText } from './ui.jsx';

// Change your own password (any account). Used on the Profile page and the admin's My account page.
export default function ChangePassword({ toast }) {
  const empty = { current: '', next: '', confirm: '' };
  const [f, setF] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (f.next !== f.confirm) return setError('The two new passwords don’t match.');
    setBusy(true);
    try {
      await api('/auth/password', { method: 'POST', body: { current: f.current, next: f.next } });
      setF(empty);
      toast('Password changed. Other devices logged in to this account were logged out.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Change password</h2>
      <label className="f"><span>Current password</span>
        <input type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required />
      </label>
      <label className="f"><span>New password (at least 8 characters)</span>
        <input type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={set('next')} required />
      </label>
      <label className="f"><span>New password again</span>
        <input type="password" autoComplete="new-password" minLength={8} value={f.confirm} onChange={set('confirm')} required />
      </label>
      <div className="mut sm">You stay logged in here. Any other browser or phone logged in to this account is logged out.</div>
      <ErrorText>{error}</ErrorText>
      <button className="btn pri self-start" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}
