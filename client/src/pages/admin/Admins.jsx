import { useState } from 'react';
import { api, fmt, useLoad } from '../../api.js';
import { ErrorText, Loading, useToast } from '../../components/ui.jsx';

export default function Admins() {
  const state = useLoad(() => api('/admin/admins'));
  const [toastNode, toast] = useToast();

  const toggle = async (a) => {
    if (a.active && !window.confirm(`Turn off ${a.name}'s admin account? They are logged out right away, and their open disputes go back to the unassigned list.`)) return;
    try {
      await api(`/admin/admins/${a.id}/${a.active ? 'deactivate' : 'reactivate'}`, { method: 'POST' });
      toast(a.active ? `${a.name} can no longer log in.` : `${a.name} can log in again.`);
      state.reload();
    } catch (e) {
      toast(e.message);
    }
  };

  return (
    <div className="stack-page">
      <h1>Admins</h1>
      <div className="mut sm">Every admin can verify workers and decide disputes. Each dispute shows who is handling it, so two admins don't work on the same case.</div>
      <Loading state={state}>{(d) => (
        <div className="card">
          <table className="stack">
            <thead><tr><th>Admin</th><th className="n">Open disputes</th><th className="n">Decided</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {d.admins.map((a) => (
                <tr key={a.id}>
                  <td data-l="Admin"><b>{a.name}</b>{a.id === d.me && <span className="mut"> (you)</span>}<div className="mut sm">{a.email} · added {fmt(a.created_at)}</div></td>
                  <td data-l="Open" className="n">{a.open_disputes}</td>
                  <td data-l="Decided" className="n">{a.decided}</td>
                  <td data-l="Status">{a.active ? <span className="bdg">Active</span> : <span className="bdg red">Turned off</span>}</td>
                  <td>{a.id !== d.me && <button className={`btn${a.active ? ' warn' : ''}`} onClick={() => toggle(a)}>{a.active ? 'Turn off' : 'Turn on'}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}</Loading>
      <AddAdmin done={() => { state.reload(); }} toast={toast} />
      {toastNode}
    </div>
  );
}

function AddAdmin({ done, toast }) {
  const empty = { name: '', email: '', password: '' };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/admin/admins', { method: 'POST', body: form });
      toast(`${form.name} was added. Give them the starting password privately; they log in at /admin.`);
      setForm(empty);
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Add an admin</h2>
      <label className="f"><span>Name</span><input value={form.name} onChange={set('name')} required /></label>
      <label className="f"><span>Email</span><input type="email" autoComplete="off" value={form.email} onChange={set('email')} required /></label>
      <label className="f"><span>Starting password (at least 8 characters)</span><input type="text" autoComplete="new-password" minLength="8" value={form.password} onChange={set('password')} required /></label>
      <ErrorText>{error}</ErrorText>
      <button className="btn pri self-start" disabled={busy}>{busy ? 'Adding…' : 'Add admin'}</button>
    </form>
  );
}
