import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, peso, fmt, firstName } from '../api.js';
import { Steps, STATUS_LABEL, Countdown, Modal, ErrorText } from './ui.jsx';
import Camera from './Camera.jsx';
import Chat from './Chat.jsx';
import Avatar from './Avatar.jsx';
import { DeadlineModal, DemoClock } from './Deadline.jsx';

const CHAT_OPEN = ['requested', 'quoted', 'agreed', 'escrow', 'working'];

// What the customer is told when the worker's appeal against their review is decided
const APPEAL_DECISION = {
  kept: 'The worker appealed your review. An admin checked the job and kept your review as it is.',
  not_counted: 'The worker appealed your review. An admin checked the job and decided it won’t count in the worker’s rating. It still shows on their profile.',
  removed: 'The worker appealed your review. An admin checked the job and removed your review from the worker’s profile.',
};

function Photo({ src, caption }) {
  if (!src) return null;
  return (
    <figure className="iss">
      <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={caption} /></a>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function stamp(lat, lng, at) {
  return lat != null ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)} · ${fmt(at)}` : '';
}

export default function JobCard({ job: j, role, workerIsNew, rules, onChange, toast }) {
  const nav = useNavigate();
  const [modal, setModal] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Runs an API call, then reloads the list
  const act = async (fn, okMessage) => {
    setError('');
    setBusy(true);
    try {
      await fn();
      if (okMessage) toast?.(okMessage);
      setModal(null);
      onChange();
    } catch (e) {
      setError(e.message);
      if (e.status === 422) { setModal(null); onChange(); }
    } finally {
      setBusy(false);
    }
  };
  const post = (path, body) => api(`/jobs/${j.id}${path}`, { method: 'POST', body });

  const pay = async () => {
    setBusy(true);
    try {
      const r = await post('/checkout');
      if (r.url) window.location.href = r.url;   // PayMongo test checkout
      else nav(`/c/pay/${j.id}`);                // simulated checkout
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const sendPhoto = (kind) => async (blob, pos) => {
    const form = new FormData();
    form.append('photo', blob, `${kind}.jpg`);
    form.append('lat', pos.lat);
    form.append('lng', pos.lng);
    await api(`/jobs/${j.id}/photo/${kind}`, { method: 'POST', form });
    toast?.(kind === 'before' ? 'Before photo saved with GPS and server time.' : 'After photo saved. The customer can now approve or report.');
    setModal(null);
    onChange();
  };

  const other = role === 'customer' ? `${j.worker_name} · ${j.trade}` : `${j.customer_name} · Brgy. ${j.customer_barangay}`;

  return (
    <div className="card">
      <div className="row">
        <span className="mut sm who-name">
          <Avatar name={role === 'customer' ? j.worker_name : j.customer_name} photo={j.other_photo} size={32} />
          Job #{j.id} · {other}
        </span>
        <span className={`bdg${j.status === 'disputed' || j.no_show ? ' red' : ''}`}>{j.no_show ? 'Cancelled · worker didn’t come' : STATUS_LABEL[j.status]}</span>
      </div>
      <div className="row">
        <div className="nm">{j.title}</div>
        <div className="nm">{j.price != null ? peso(j.price) : <span className="mut sm">Awaiting quote</span>}</div>
      </div>
      {j.description && <div className="mut">{j.description}</div>}
      <Photo src={j.issue_photo} caption="Customer's photo of the problem" />
      {j.status !== 'declined' && !j.no_show && <Steps status={j.status} />}
      {(j.before_photo || j.after_photo) && (
        <div className="ph">
          <Photo src={j.before_photo} caption={`Before · ${stamp(j.before_lat, j.before_lng, j.before_at)}`} />
          <Photo src={j.after_photo} caption={`After · ${stamp(j.after_lat, j.after_lng, j.after_at)}`} />
        </div>
      )}
      {j.dispute_reason && (
        <div className="info"><b>Complaint:</b> {j.dispute_reason}{j.dispute_video && <> · <a href={j.dispute_video} target="_blank" rel="noreferrer">Watch video</a></>}</div>
      )}
      {j.worker_reply && (
        <div className="info"><b>Worker's reply:</b> {j.worker_reply}{j.worker_reply_photo && <Photo src={j.worker_reply_photo} caption="Worker's extra photo" />}</div>
      )}
      {j.admin_messages?.length > 0 && (
        <div className="msgs" aria-label="Messages from HandyHub">
          {j.admin_messages.map((m) => (
            <div key={m.id} className="msg">
              <div className="meta"><b>{firstName(m.admin_name)} · HandyHub admin</b><span>· {fmt(m.created_at)}</span></div>
              {m.body}
            </div>
          ))}
        </div>
      )}

      {j.appeal_decision && (
        <div className="msg" role="status">
          <div className="meta"><b>{firstName(j.appeal_decision.admin_name)} · HandyHub admin</b><span>· {fmt(j.appeal_decision.decided_at)}</span></div>
          {APPEAL_DECISION[j.appeal_decision.status]}
          {j.appeal_decision.note && <div className="mt"><b>Admin's note:</b> {j.appeal_decision.note}</div>}
        </div>
      )}

      {/* ---------- customer actions ---------- */}
      {role === 'customer' && <>
        {j.status === 'requested' && <span className="mut">The worker is checking your photo to estimate a price.</span>}
        {j.status === 'quoted' && <>
          {j.counter_price != null && <div className="info">You offered <b>{peso(j.counter_price)}</b>. Waiting for {firstName(j.worker_name)} to answer. You can still accept the quote.</div>}
          {j.worker_booked_elsewhere && <div className="info">{firstName(j.worker_name)} is booked on another job right now. You can accept when they finish it.</div>}
          <div className="btns">
            <button className="btn pri" disabled={busy || j.worker_booked_elsewhere} onClick={() => act(() => post('/accept-quote'), 'Quote accepted. Pay into escrow to confirm the booking.')}>Accept quote · {peso(j.price)}</button>
            <button className="btn" disabled={busy} onClick={() => setModal('offer')}>{j.counter_price != null ? 'Change my offer' : 'Offer a different price'}</button>
            <button className="btn" disabled={busy} onClick={() => act(() => post('/decline-quote'))}>Decline</button>
          </div>
        </>}
        {j.status === 'agreed' && <>
          {j.worker_booked_elsewhere && <div className="info">{firstName(j.worker_name)} is booked on another job right now. You can pay when they finish it.</div>}
          <div className="btns">
            <button className="btn pri" disabled={busy || j.worker_booked_elsewhere} onClick={pay}>Pay {peso(j.price)} into escrow</button>
            <button className="btn" disabled={busy} onClick={() => setModal('cancelbooking')}>Cancel booking</button>
          </div>
        </>}
        {(j.status === 'escrow' || j.status === 'working') && <span className="mut">Your payment is held safely. The worker gets it only after you approve.</span>}
        {j.status === 'escrow' && j.no_show_at && <>
          {j.time_request_at && (
            <div className="card soft">
              <div><b>{firstName(j.worker_name)}</b> asked for more time: arrive by <b>{fmt(j.time_request_at)}</b> (now {fmt(j.no_show_at)}).</div>
              <div className="btns">
                <button className="btn pri" disabled={busy} onClick={() => act(() => post('/time-request/accept'), `Deadline moved to ${fmt(j.time_request_at)}.`)}>Give more time</button>
                <button className="btn" disabled={busy} onClick={() => act(() => post('/time-request/decline'), 'Request declined. The deadline stays the same.')}>Decline</button>
              </div>
            </div>
          )}
          {Date.now() >= new Date(j.no_show_at).getTime()
            ? <button className="btn warn self-start" disabled={busy} onClick={() => setModal('noshow')}>Worker didn't come · cancel and get a refund</button>
            : <span className="mut sm">{firstName(j.worker_name)} must arrive by <b>{fmt(j.no_show_at)}</b>. If not, you can cancel for a full refund.</span>}
          {j.arrive_window && <button className="btn self-start" disabled={busy} onClick={() => setModal('arrive')}>Change arrival time</button>}
        </>}
        {j.no_show && <span className="mut">You cancelled because the worker didn't come. {peso(j.price)} was refunded in full.</span>}
        {j.no_show && (j.reviewed
          ? <span className="bdg self-start">Rated ✓</span>
          : <button className="btn pri self-start" onClick={() => setModal('rate')}>Review {firstName(j.worker_name)}</button>)}
        {j.status === 'review' && <>
          <Countdown until={j.release_at} />
          <div className="btns">
            <button className="btn pri" disabled={busy} onClick={() => act(() => post('/approve'), 'Approved. Payment released to the worker.')}>Approve and release</button>
            <button className="btn warn" disabled={busy} onClick={() => setModal('dispute')}>Report a problem</button>
          </div>
        </>}
        {j.status === 'disputed' && <span className="mut">Payment frozen. {j.worker_reply ? 'The worker has replied. ' : ''}An admin is reviewing the photos and your video.</span>}
        {['released', 'split'].includes(j.status) && (
          <div className="btns">
            {j.reviewed ? <span className="bdg">Rated ✓</span> : <button className="btn pri" onClick={() => setModal('rate')}>Rate {firstName(j.worker_name)}</button>}
            {j.vouched ? <span className="bdg">Vouched ✓</span> : (
              <button className="btn" disabled={busy} onClick={() => act(async () => {
                const r = await post('/vouch');
                toast?.(r.trusted ? `${j.worker_name} is now a Trusted Neighbor in ${r.barangay}!` : `Vouch recorded (${r.count} households in ${r.barangay}).`);
              })}>Vouch as a neighbor</button>
            )}
          </div>
        )}
      </>}

      {/* ---------- worker actions ---------- */}
      {role === 'worker' && <>
        {j.status === 'requested' && <QuoteForm job={j} isNew={workerIsNew} rules={rules} busy={busy}
          onQuote={(price, note) => act(() => post('/quote', { price, note }), 'Quote sent to the customer.')}
          onDecline={() => act(() => post('/decline'))} />}
        {j.status === 'quoted' && (j.counter_price != null
          ? <div className="card soft">
              <div><b>{j.customer_name}</b> offered <b>{peso(j.counter_price)}</b> instead of your quote of {peso(j.price)}.</div>
              <div className="btns">
                <button className="btn pri" disabled={busy} onClick={() => act(() => post('/counter/accept'), `Agreed at ${peso(j.counter_price)}. The customer can now pay into escrow.`)}>Accept {peso(j.counter_price)}</button>
                <button className="btn" disabled={busy} onClick={() => act(() => post('/counter/decline'), `Offer declined. Your quote stays at ${peso(j.price)}.`)}>Decline offer</button>
                <button className="btn" disabled={busy} onClick={() => setModal('requote')}>Send a new quote</button>
              </div>
            </div>
          : <div className="btns">
              <span className="mut">Quote sent. Waiting for the customer to accept.</span>
              <button className="btn" disabled={busy} onClick={() => setModal('requote')}>Change quote</button>
            </div>)}
        {['requested', 'quoted'].includes(j.status) && j.worker_booked_elsewhere && (
          <span className="mut sm">You're booked on another job. You can quote, but the customer can only accept after you finish it.</span>
        )}
        {j.status === 'agreed' && <>
          <span className="mut">Waiting for the customer to pay into escrow. Don't start yet. You won't get new requests while this booking is open.</span>
          <button className="btn self-start" disabled={busy} onClick={() => setModal('cancelbooking')}>Cancel booking</button>
        </>}
        {j.status === 'escrow' && <>
          <button className="btn pri" onClick={() => setModal('before')}>I've arrived · take BEFORE photo</button>
          {j.no_show_at && <span className="mut sm">Arrive and take the BEFORE photo by <b>{fmt(j.no_show_at)}</b>. After that, the customer can cancel for a full refund.</span>}
          {j.time_request_at
            ? <span className="mut sm">You asked to arrive by {fmt(j.time_request_at)}. Waiting for the customer to answer.</span>
            : j.arrive_window && new Date(j.no_show_at) < new Date(j.arrive_window.max) && (
              <button className="btn self-start" disabled={busy} onClick={() => setModal('asktime')}>Ask for more time</button>
            )}
        </>}
        {j.no_show && <span className="mut">The customer cancelled because you didn't arrive. The payment was refunded to them.</span>}
        {j.status === 'working' && <button className="btn pri" onClick={() => setModal('after')}>Done · take AFTER photo</button>}
        {j.status === 'review' && <><Countdown until={j.release_at} /><span className="mut sm">Pays to your wallet automatically if the customer doesn't respond.</span></>}
        {j.status === 'disputed' && (j.worker_reply
          ? <span className="mut">Your reply was sent. The admin will decide soon.</span>
          : <button className="btn pri" onClick={() => setModal('reply')}>Tell your side to the admin</button>)}
      </>}

      {(j.message_count > 0 || CHAT_OPEN.includes(j.status)) && (
        <button className="btn self-start" aria-expanded={chatOpen} onClick={() => setChatOpen(!chatOpen)}>
          {chatOpen ? 'Hide chat' : `Chat with ${role === 'customer' ? firstName(j.worker_name) : j.customer_name}${j.message_count ? ` (${j.message_count})` : ''}`}
        </button>
      )}
      {chatOpen && <Chat job={j} role={role} onChange={onChange} />}

      {rules?.demoTools && !['released', 'refunded', 'split', 'declined'].includes(j.status) && (
        <DemoClock job={j} rules={rules} onChange={onChange} toast={toast} />
      )}

      <ErrorText>{error}</ErrorText>

      {modal === 'offer' && <PriceModal busy={busy} error={error} onClose={() => setModal(null)}
        title={`Offer a different price to ${firstName(j.worker_name)}`}
        intro={`The quote is ${peso(j.price)}. ${firstName(j.worker_name)} can accept your offer, decline it, or send a new quote.`}
        cap={j.worker_is_new ? rules?.newWorkerCap : null} min={rules?.minPrice} start={j.counter_price}
        button="Send offer"
        onSubmit={(price, note) => act(() => post('/counter', { price, note }), 'Offer sent. You’ll see the answer here and in the chat.')} />}
      {modal === 'requote' && <PriceModal busy={busy} error={error} onClose={() => setModal(null)}
        title="Send a new quote"
        intro={`Your current quote is ${peso(j.price)}.${j.counter_price != null ? ` The customer offered ${peso(j.counter_price)}; a new quote replaces that offer.` : ''}`}
        cap={workerIsNew ? rules?.newWorkerCap : null} min={rules?.minPrice}
        button="Send new quote"
        onSubmit={(price, note) => act(() => post('/quote', { price, note }), 'New quote sent to the customer.')} />}
      {modal === 'arrive' && <DeadlineModal job={j} mode="set" busy={busy} error={error} onClose={() => setModal(null)}
        onSubmit={(at) => act(() => post('/arrive-by', { at }), 'Arrival deadline changed. The worker can see it in the chat.')} />}
      {modal === 'asktime' && <DeadlineModal job={j} mode="request" busy={busy} error={error} onClose={() => setModal(null)}
        onSubmit={(at, note) => act(() => post('/time-request', { at, note }), 'Request sent. The deadline changes if the customer accepts.')} />}
      {modal === 'cancelbooking' && (
        <Modal title={`Cancel the booking for job #${j.id}?`} onClose={() => setModal(null)}>
          <div>Nothing has been paid yet, so no money moves. The job closes and {role === 'customer' ? firstName(j.worker_name) : 'you'} can take other jobs again.</div>
          <ErrorText>{error}</ErrorText>
          <div className="btns">
            <button className="btn warn" disabled={busy} onClick={() => act(() => post('/cancel-booking'), 'Booking cancelled.')}>Cancel booking</button>
            <button className="btn" onClick={() => setModal(null)}>Keep it</button>
          </div>
        </Modal>
      )}
      {modal === 'noshow' && (
        <Modal title="Cancel: the worker didn't come" onClose={() => setModal(null)}>
          <div>{firstName(j.worker_name)} hasn't taken the BEFORE photo, which is how the app knows a worker arrived.</div>
          <ul className="chk sm">
            <li><b className="y">✓</b>The job is cancelled right away. You don't need an admin.</li>
            <li><b className="y">✓</b>Your {peso(j.price)} is refunded in full.</li>
            <li><b className="y">✓</b>You can leave a review. It will be marked “Didn't show up”.</li>
          </ul>
          <ErrorText>{error}</ErrorText>
          <div className="btns">
            <button className="btn warn" disabled={busy} onClick={() => act(() => post('/no-show'), 'Job cancelled and refunded. You can now review the worker.')}>Cancel and refund</button>
            <button className="btn" onClick={() => setModal(null)}>Keep waiting</button>
          </div>
        </Modal>
      )}
      {modal === 'dispute' && <DisputeModal job={j} rules={rules} busy={busy} error={error} onClose={() => setModal(null)}
        onSubmit={(form) => act(() => api(`/jobs/${j.id}/dispute`, { method: 'POST', form }), 'Payment frozen. The worker can reply, then an admin decides.')} />}
      {modal === 'rate' && <RateModal job={j} busy={busy} error={error} onClose={() => setModal(null)}
        onSubmit={(body) => act(() => post('/review', body), 'Thanks! Your review is on the worker’s profile.')} />}
      {modal === 'reply' && <ReplyModal busy={busy} error={error} onClose={() => setModal(null)}
        onSubmit={(form) => act(() => api(`/jobs/${j.id}/reply`, { method: 'POST', form }), 'Reply sent to the admin.')} />}
      {(modal === 'before' || modal === 'after') && (
        <Camera title={modal === 'before' ? 'Before photo · live camera' : 'After photo · live camera'} onClose={() => setModal(null)} onCapture={sendPhoto(modal)} />
      )}
    </div>
  );
}

// Price plus an optional note, used for the customer's counter-offer and the worker's new quote
function PriceModal({ title, intro, cap, min, start, button, busy, error, onClose, onSubmit }) {
  const [price, setPrice] = useState(start ? String(start) : '');
  const [note, setNote] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <div className="mut sm">{intro}</div>
      <label className="f"><span>Price (₱)</span>
        <input type="number" min={min || 200} max={cap || undefined} step="50" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      {cap && <div className="mut sm">This worker is new, so the price can be up to {peso(cap)}.</div>}
      <label className="f"><span>Note (optional)</span>
        <textarea rows="2" maxLength="300" placeholder="e.g. Regular cleaning only, no chemical wash" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" disabled={busy || !price} onClick={() => onSubmit(Number(price), note)}>{button}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function QuoteForm({ job, isNew, rules, busy, onQuote, onDecline }) {
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  return (
    <div className="card soft">
      <label className="f"><span>Your price estimate (₱)</span>
        <input type="number" min={rules?.minPrice || 200} step="50" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      {isNew && <div className="mut sm">As a new worker you can quote up to {peso(rules?.newWorkerCap || 1500)}.</div>}
      <label className="f"><span>What the price covers (optional)</span>
        <input maxLength="300" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Parts and labor, 1 visit" />
      </label>
      <div className="btns">
        <button className="btn pri" disabled={busy || !price} onClick={() => onQuote(Number(price), note)}>Send quote</button>
        <button className="btn" disabled={busy} onClick={onDecline}>Decline job #{job.id}</button>
      </div>
    </div>
  );
}

function DisputeModal({ job, busy, error, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [video, setVideo] = useState(null);
  const submit = () => {
    const form = new FormData();
    form.append('reason', reason);
    if (video) form.append('video', video);
    onSubmit(form);
  };
  return (
    <Modal title={`Report a problem with job #${job.id}`} onClose={onClose}>
      <div className="mut sm">Reporting freezes the payment. The worker can reply, then an admin compares the before and after photos with your video.</div>
      <label className="f"><span>What's wrong?</span><textarea rows="3" maxLength="500" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <label className="f"><span>Video of the problem (required)</span>
        <input type="file" accept="video/*" capture="environment" onChange={(e) => setVideo(e.target.files[0] || null)} />
      </label>
      <div className="note">Video proof is required. Photos can be easily edited, so a report without a video is <b>automatically rejected</b> and the payment is not frozen.</div>
      <div className="mut sm">Complaints the admin rejects because the work was done correctly are counted. After 3, new bookings on your account are paused.</div>
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn warn" disabled={busy} onClick={submit}>{busy ? 'Uploading…' : 'Freeze payment and report'}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function RateModal({ job, busy, error, onClose, onSubmit }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <Modal title={`Rate ${job.worker_name}`} onClose={onClose}>
      <div className="mut sm">Only you can rate this job, because you paid for it and it's finished.</div>
      {job.no_show && <div className="info">The worker didn't come. Your review will be marked “Didn't show up” on their profile.</div>}
      {job.ruling === 'worker' && <div className="info">The admin ruled this job was done correctly. Your review will show that note and count half in the rating.</div>}
      <div className="stars" role="group" aria-label="Stars">
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} className={i <= stars ? 'on' : ''} aria-label={`${i} star${i > 1 ? 's' : ''}`} onClick={() => setStars(i)}>★</button>
        ))}
      </div>
      <label className="f"><span>Comment (optional)</span><textarea rows="2" maxLength="300" value={comment} onChange={(e) => setComment(e.target.value)} /></label>
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" disabled={busy || !stars} onClick={() => onSubmit({ stars, comment })}>Submit review</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function ReplyModal({ busy, error, onClose, onSubmit }) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const [camera, setCamera] = useState(false);
  if (camera) {
    return <Camera title="Extra photo · live camera" onClose={() => setCamera(false)}
      onCapture={async (blob) => { setPhoto(blob); setCamera(false); }} />;
  }
  const submit = () => {
    const form = new FormData();
    form.append('text', text);
    if (photo) form.append('photo', photo, 'reply.jpg');
    onSubmit(form);
  };
  return (
    <Modal title="Tell your side before the admin decides" onClose={onClose}>
      <label className="f"><span>What did you do, and why is the job done right?</span>
        <textarea rows="4" maxLength="500" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="btns">
        <button className="btn" onClick={() => setCamera(true)}>{photo ? 'Retake extra photo' : 'Add extra photo (live camera)'}</button>
        {photo && <span className="bdg">Photo added ✓</span>}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" disabled={busy} onClick={submit}>Send reply to admin</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
