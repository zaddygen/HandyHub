import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useLoad, firstName } from '../../api.js';
import { ReviewList, UpheldList, NoShows } from '../../components/WorkerRecord.jsx';
import { useAuth } from '../../auth.jsx';
import { Loading, ErrorText, PhotoInput } from '../../components/ui.jsx';
import Badges, { Stars } from '../../components/Badges.jsx';
import Avatar from '../../components/Avatar.jsx';

export default function WorkerProfile() {
  const { id } = useParams();
  const { me } = useAuth();
  const state = useLoad(() => api(`/workers/${id}`), [id]);

  return (
    <div className="stack-page">
      <Link to="/c/find" className="btn back">← Back</Link>
      <Loading state={state}>{({ worker: w, reviews, upheld, no_shows, photos, barangay }) => <>
        <div className="card">
          <div className="who-name">
            <Avatar name={w.name} photo={w.photo} size={80} />
            <div><h1>{w.name}</h1><div className="mut">{w.trade} · based in {w.area}</div></div>
          </div>
          <div><Stars w={w} /></div>
          <Badges w={w} barangay={barangay} verified />
          <ul className="chk sm">
            <li><b className="y">✓</b>Government ID checked by admin</li>
            {w.tesda && <li><b className="y">✓</b>TESDA certificate checked by admin{w.cert_name ? ` · ${w.cert_name}` : ''}</li>}
            <li><b className="y">✓</b>Passed the {w.trade.toLowerCase()} skill quiz</li>
            <li><b className="y">✓</b>{w.past_photos} past-work photos</li>
          </ul>
          {photos.length > 0 && <div className="thumbs">{photos.map((p, i) => <img key={i} src={p} alt={`Past work ${i + 1}`} />)}</div>}
        </div>

        {me.restricted
          ? <div className="note">Booking is paused on your account.</div>
          : w.busy
            ? <div className="card"><h2>Request a repair</h2><div className="info">{firstName(w.name)} is booked on another job right now. Workers take one job at a time, so you can send a request when they finish it.</div></div>
            : <RequestForm worker={w} />}

        <div className="card">
          <h2>Reviews</h2>
          <NoShows n={no_shows} />
          <ReviewList reviews={reviews} />
          <div className="mut sm">Only customers who paid for and finished a job with {firstName(w.name)} can leave a review. Customer names are hidden.</div>
        </div>

        <div className="card">
          <h2>Complaints upheld by admin</h2>
          <UpheldList upheld={upheld} />
        </div>
      </>}</Loading>
    </div>
  );
}

function RequestForm({ worker: w }) {
  const nav = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!photo) return setError('Add a photo of the problem so the worker can estimate the price.');
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('workerId', w.id);
    form.append('title', title);
    form.append('description', description);
    form.append('photo', photo);
    try {
      await api('/jobs', { method: 'POST', form });
      nav('/c/jobs');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Request a repair</h2>
      <label className="f"><span>What needs fixing?</span><input maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Outlet sparks when plugging in" required /></label>
      <label className="f"><span>Details</span><textarea rows="3" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <PhotoInput label="Photo of what needs fixing (required)" file={photo} onChange={setPhoto} />
      <div className="mut sm">
        {firstName(w.name)} looks at your photo, estimates the price and sends you a quote. You pay only after you accept it.
        {w.is_new && ' New workers can quote up to ₱1,500 until they finish 3 jobs with good ratings.'}
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn pri" disabled={busy}>{busy ? 'Sending…' : `Send request to ${firstName(w.name)}`}</button>
    </form>
  );
}
