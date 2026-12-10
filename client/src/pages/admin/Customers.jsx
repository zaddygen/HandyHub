import { api, useLoad } from '../../api.js';
import { Loading, useToast } from '../../components/ui.jsx';

export default function Customers() {
  const state = useLoad(() => api('/admin/customers'));
  const [toastNode, toast] = useToast();

  const lift = async (c) => {
    try {
      await api(`/admin/customers/${c.id}/lift`, { method: 'POST' });
      toast(`Bookings resumed for ${c.name}. They stay on warning.`);
      state.reload();
    } catch (e) {
      toast(e.message);
    }
  };

  return (
    <div className="stack-page">
      <h1>Customers</h1>
      <Loading state={state}>{(d) => <>
        <div className="mut sm">Rejected complaints: warning at {d.rules.strikeWarn}, bookings paused at {d.rules.strikeLimit}.</div>
        <div className="card">
          <table className="stack">
            <thead><tr><th>Customer</th><th>Barangay</th><th>Jobs</th><th>Rejected complaints</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {d.customers.map((c) => (
                <tr key={c.id}>
                  <td data-l="Customer"><b>{c.name}</b><div className="mut sm">{c.email}</div></td>
                  <td data-l="Barangay">{c.barangay}</td>
                  <td data-l="Jobs" className="n">{c.jobs}</td>
                  <td data-l="Rejected" className="n">{c.strikes}</td>
                  <td data-l="Status">{c.restricted ? <span className="bdg red">Limited</span> : c.strikes >= d.rules.strikeWarn ? <span className="bdg sun">Warned</span> : <span className="bdg">Good standing</span>}</td>
                  <td>{c.restricted && <button className="btn" onClick={() => lift(c)}>Lift limit</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}</Loading>
      {toastNode}
    </div>
  );
}
