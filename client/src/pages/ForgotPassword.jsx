import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorText } from '../components/ui.jsx';
import Logo from '../components/Logo.jsx';

// Step 1: ask for a reset link. ?admin=1 when coming from the admin log-in page.
export function ForgotPassword() {
  const [params] = useSearchParams();
  const backTo = params.get('admin') ? '/admin' : '/login';
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      setSent(await api('/auth/forgot', { method: 'POST', body: { email } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-head"><Logo size={52} /><div><h1>HandyHub</h1><p>Reset your password</p></div></div>
      {sent ? (
        <div className="card">
          <h2>Check your email</h2>
          <div>If <b>{email}</b> has a HandyHub account, we sent a link to set a new password. It works once, for {sent.minutes} minutes.</div>
          {sent.devLink && (
            <div className="demo">
              <div className="sm"><b>Demo mode:</b> no email service is set up yet, so here is the link that would be emailed.</div>
              <a href={sent.devLink}>Open the reset link</a>
            </div>
          )}
          <Link to={backTo} className="btn self-start">Back to log in</Link>
        </div>
      ) : (
        <form className="card" onSubmit={submit}>
          <h2>Forgot password</h2>
          <div className="mut sm">Enter the email you signed up with. We'll send you a link to set a new password.</div>
          <label className="f"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <ErrorText>{error}</ErrorText>
          <button className="btn pri" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          <div className="mut sm"><Link to={backTo}>Back to log in</Link></div>
        </form>
      )}
    </div>
  );
}

// Step 2: the page the emailed link opens (/reset-password?token=…)
export function ResetPassword() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const token = params.get('token') || '';
  const [f, setF] = useState({ password: '', confirm: '' });
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!token) setError('This reset link is incomplete. Ask for a new one.'); }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (f.password !== f.confirm) return setError('The two passwords don’t match.');
    setBusy(true);
    try {
      setDone(await api('/auth/reset', { method: 'POST', body: { token, password: f.password } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-head"><Logo size={52} /><div><h1>HandyHub</h1><p>Set a new password</p></div></div>
      {done ? (
        <div className="card">
          <h2>Password changed</h2>
          <div>You can now log in with your new password. Any device that was logged in to your account was logged out.</div>
          <button className="btn pri self-start" onClick={() => nav(done.role === 'admin' ? '/admin' : '/login')}>Go to log in</button>
        </div>
      ) : (
        <form className="card" onSubmit={submit}>
          <h2>New password</h2>
          <label className="f"><span>New password (at least 8 characters)</span>
            <input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
          </label>
          <label className="f"><span>New password again</span>
            <input type="password" autoComplete="new-password" minLength={8} value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required />
          </label>
          <ErrorText>{error}</ErrorText>
          <button className="btn pri" disabled={busy || !token}>{busy ? 'Saving…' : 'Save new password'}</button>
          <div className="mut sm"><Link to="/forgot-password">Ask for a new link</Link></div>
        </form>
      )}
    </div>
  );
}
