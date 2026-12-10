import { peso, fmt } from '../api.js';

// The server never sends customer names here, so this is placeholder text that is blurred.
// Inspecting the page can't reveal a real name.
export function HiddenName() {
  return <span className="hidden-name" aria-label="Customer name hidden" title="Customer names are hidden for privacy">Customer Name</span>;
}

const APPEAL = {
  pending: ['Appeal sent · waiting for an admin. The review still counts until then.', 'sun'],
  kept: ['Appeal rejected · the review stays', ''],
  not_counted: ['Appeal accepted · no longer counts in your rating', ''],
  removed: ['Appeal accepted · removed from your profile', ''],
};

// appeal = { rules, onAppeal } on the worker's own page; leave it out on the public profile.
export function ReviewList({ reviews, empty = 'No reviews yet.', appeal }) {
  if (!reviews.length) return <div className="mut">{empty}</div>;
  const canAppeal = (r) => appeal && !r.appeal_status && r.stars <= appeal.rules.appealMaxStars
    && Date.now() - new Date(r.created_at).getTime() <= appeal.rules.appealDays * 24 * 3600e3;
  return reviews.map((r, i) => (
    <div key={r.id ?? i} className="rv">
      <div className="row sm">
        <b className="starline">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</b>
        <span className="mut"><HiddenName /> · Brgy. {r.barangay} · {fmt(r.created_at)}</span>
      </div>
      {r.no_show && <div className="bdg red self-start">Didn't show up · the customer was refunded</div>}
      {r.comment && <div className="sm">{r.comment}</div>}
      {r.half_weight && !r.excluded && <div className="bdg self-start">Complaint rejected by admin · counts half</div>}
      {r.half_weight && !r.excluded && <div className="mut sm">The customer reported a problem, and the admin ruled the work was done correctly.</div>}
      {r.excluded && !appeal && <div className="bdg self-start">Reviewed by admin · doesn't count in the rating</div>}
      {r.appeal_status && <div className={`bdg self-start ${APPEAL[r.appeal_status][1]}`}>{APPEAL[r.appeal_status][0]}</div>}
      {r.appeal_note && r.appeal_status !== 'pending' && <div className="mut sm"><b>Admin's note:</b> {r.appeal_note}</div>}
      {canAppeal(r) && <button className="btn self-start" onClick={() => appeal.onAppeal(r)}>Appeal this review</button>}
    </div>
  ));
}

// Paid jobs the worker never arrived for (cancelled by the customer and refunded)
export function NoShows({ n }) {
  if (!n) return null;
  return <div className="note sm">Didn't show up for {n} paid job{n > 1 ? 's' : ''}. The customer{n > 1 ? 's were' : ' was'} refunded in full.</div>;
}

// Jobs where the admin agreed with the customer's complaint
export function UpheldList({ upheld }) {
  if (!upheld.length) return <div className="mut">No complaints were upheld against this worker.</div>;
  return upheld.map((d, i) => (
    <div key={i} className="rv">
      <div className="row sm">
        <b>{d.title}</b>
        <span className="mut"><HiddenName /> · Brgy. {d.barangay} · {fmt(d.decided_at)}</span>
      </div>
      {d.ruling === 'refund'
        ? <span className="bdg red self-start">Refunded to customer · {peso(d.price)}</span>
        : <span className="bdg sun self-start">Split · worker got {peso(d.worker_share)} of {peso(d.price)}</span>}
      <div className="sm"><b>Complaint:</b> {d.reason}</div>
      {d.worker_reply && <div className="sm mut"><b>Worker's reply:</b> {d.worker_reply}</div>}
    </div>
  ));
}
