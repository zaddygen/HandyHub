import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useLoad } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Loading } from '../../components/ui.jsx';
import Badges, { Stars } from '../../components/Badges.jsx';
import StrikeBanner from './StrikeBanner.jsx';
import Avatar from '../../components/Avatar.jsx';

export default function FindWorkers() {
  const { meta } = useAuth();
  const [trade, setTrade] = useState('All');
  const state = useLoad(() => api(`/workers?trade=${encodeURIComponent(trade)}`), [trade]);

  return (
    <div className="stack-page">
      <h1>Find a verified worker</h1>
      {meta.city && <div className="mut">Serving the barangays of {meta.city}</div>}
      <StrikeBanner />
      <div className="chips">
        {['All', ...meta.trades].map((t) => (
          <button key={t} className="chip" aria-pressed={trade === t} onClick={() => setTrade(t)}>{t}</button>
        ))}
      </div>
      <Loading state={state}>{(d) => d.workers.length ? d.workers.map((w) => (
        <div key={w.id} className="card">
          <div className="row">
            <div className="who-name">
              <Avatar name={w.name} photo={w.photo} size={52} />
              <div><div className="nm">{w.name}</div><div className="mut">{w.trade} · based in {w.area}</div></div>
            </div>
            <Link className="btn" to={`/c/workers/${w.id}`}>View and book</Link>
          </div>
          <div className="sm"><Stars w={w} /></div>
          <Badges w={w} barangay={d.barangay} />
        </div>
      )) : <div className="empty">No verified workers for this trade yet.</div>}</Loading>
    </div>
  );
}
