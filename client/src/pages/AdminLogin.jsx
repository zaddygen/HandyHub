import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth, HOME } from '../auth.jsx';
import { ErrorText } from '../components/ui.jsx';
import Logo from '../components/Logo.jsx';

// Separate log-in page for HandyHub staff (/admin). The server only accepts admin accounts here,
// and the normal /login page turns admin accounts away.
export default function AdminLogin() {
  const { me, login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (me) return <Navigate to={HOME[me.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password, { admin: true });
      nav('/a/disputes');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="adm-auth">
      <main className="adm-box">
        <div className="adm-head">
          <h1>Log in</h1>
          <Link to="/login" className="x" aria-label="Close and go to the customer and worker log in">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </Link>
        </div>
        <div className="adm-brand"><Logo size={30} /><span><b>HandyHub</b> admin</span></div>
        <form className="adm-form" onSubmit={submit}>
          <label className="f"><span>Admin email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="f"><span>Password</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <Link to="/forgot-password?admin=1" className="sm">Forgot password?</Link>
          <ErrorText>{error}</ErrorText>
          <button className="pill pri" disabled={busy}>{busy ? 'Logging in…' : 'Admin log in'}</button>
        </form>
        <div className="mut sm">For HandyHub staff only. Customers and workers log in at the <Link to="/login">main page</Link>.</div>
      </main>
    </div>
  );
}
