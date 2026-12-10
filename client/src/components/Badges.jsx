export function Stars({ w }) {
  if (!w.review_count) return <span className="mut">No reviews yet</span>;
  return <span>★ {w.rating.toFixed(1)} <span className="mut">({w.review_count} reviews · {w.jobs_done} jobs)</span></span>;
}

// Trust badges for one barangay. Only counts are shown, never names or addresses.
export default function Badges({ w, barangay, verified }) {
  return (
    <div className="bdgs">
      {w.busy && <span className="bdg red">Booked right now</span>}
      {w.trusted && <span className="bdg sun">★ Trusted Neighbor · {barangay}</span>}
      {w.hires_here > 0 && <span className="bdg">Hired by {w.hires_here} household{w.hires_here > 1 ? 's' : ''} in {barangay}</span>}
      {w.is_new && <span className="bdg red">New · jobs up to ₱1,500</span>}
      {w.tesda && <span className="bdg sun" title={w.cert_name || 'TESDA certificate checked by HandyHub'}>✓ TESDA certified</span>}
      {verified && <span className="bdg">✓ ID verified</span>}
    </div>
  );
}
