import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth, HOME } from '../auth.jsx';
import { ErrorText } from '../components/ui.jsx';
import Logo from '../components/Logo.jsx';

export default function Login() {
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
      await login(email, password);
      nav('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-head"><Logo size={52} /><div><h1>HandyHub</h1><p>Safe, verified repairs in your barangay</p></div></div>
      <form className="card" onSubmit={submit}>
        <h2>Log in</h2>
        <label className="f"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="f"><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <Link to="/forgot-password" className="sm self-start">Forgot password?</Link>
        <ErrorText>{error}</ErrorText>
        <button className="btn pri" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <div className="mut sm">New here? <Link to="/register">Create an account</Link></div>
      </form>
      <div className="staff">
        <span className="mut sm">HandyHub staff?</span>
        <Link to="/admin" className="btn">Admin log in</Link>
      </div>
    </div>
  );
}
