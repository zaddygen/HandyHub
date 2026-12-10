import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth, HOME } from '../auth.jsx';
import { ErrorText } from '../components/ui.jsx';
import Logo from '../components/Logo.jsx';

export default function Register() {
  const { me, meta, reloadMeta, register } = useAuth();
  // Always show the current barangay and trade lists, even in a tab that was opened earlier.
  useEffect(() => { reloadMeta(); }, [reloadMeta]);
  const nav = useNavigate();
  const [f, setF] = useState({ role: 'customer', name: '', email: '', password: '', barangay: '', trade: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  if (me) return <Navigate to={HOME[me.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await register(f);
      nav(f.role === 'worker' ? '/w/onboarding' : '/c/find');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-head"><Logo size={52} /><div><h1>HandyHub</h1><p>Create your account</p></div></div>
      <form className="card" onSubmit={submit}>
        <div className="seg" role="group" aria-label="Account type">
          <button type="button" aria-pressed={f.role === 'customer'} onClick={() => setF({ ...f, role: 'customer' })}>I need repairs</button>
          <button type="button" aria-pressed={f.role === 'worker'} onClick={() => setF({ ...f, role: 'worker' })}>I'm a repair worker</button>
        </div>
        <label className="f"><span>{f.role === 'customer' ? 'Household or full name' : 'Full name (as on your ID)'}</span><input value={f.name} onChange={set('name')} required /></label>
        <label className="f"><span>Email</span><input type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></label>
        <label className="f"><span>Password (at least 8 characters)</span><input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={set('password')} required /></label>
        <label className="f"><span>Barangay{meta.city ? ` (${meta.city})` : ''}</span>
          <select value={f.barangay} onChange={set('barangay')} required>
            <option value="">Choose your barangay</option>
            {meta.barangays.map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        {f.role === 'worker' && <>
          <label className="f"><span>Trade</span>
            <select value={f.trade} onChange={set('trade')} required>
              <option value="">Choose your trade</option>
              {meta.trades.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <div className="info">Next you'll upload your government ID, add past-work photos and take a short skill quiz for your trade. A TESDA certificate is optional and earns you a “TESDA certified” badge. An admin approves you before you can take jobs.</div>
        </>}
        <ErrorText>{error}</ErrorText>
        <button className="btn pri" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <div className="mut sm">Already have an account? <Link to="/login">Log in</Link></div>
      </form>
    </div>
  );
}
