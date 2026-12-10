import { useAuth } from '../../auth.jsx';

// Warns customers whose complaints were rejected after admin review.
export default function StrikeBanner() {
  const { me, meta } = useAuth();
  const warn = meta.rules?.strikeWarn ?? 2, limit = meta.rules?.strikeLimit ?? 3;
  if (me.restricted) {
    return <div className="note"><b>Account limited.</b> {me.strikes} of your complaints were reviewed and rejected because the work was done correctly. New bookings are paused until an admin reviews your account.</div>;
  }
  if (me.strikes >= warn) {
    return <div className="note"><b>Warning:</b> {me.strikes} of your complaints were rejected after admin review. At {limit}, new bookings will be paused.</div>;
  }
  return null;
}
