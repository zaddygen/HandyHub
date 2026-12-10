import { useEffect, useRef, useState } from 'react';
import { Modal, ErrorText } from './ui.jsx';

// Live camera. For job proof (the default) there is no gallery option, so every worker's proof is fair:
// the photo is sent with the phone's GPS and the server stamps the time.
// For a profile selfie: facing="user" (front camera) and gps={false} (no location needed).
// Browsers only allow the camera on https:// pages or on localhost.
export default function Camera({ title, onCapture, onClose, facing = 'environment', gps = true }) {
  const video = useRef(null);
  const stream = useRef(null);
  const [pos, setPos] = useState(gps ? null : {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser can’t open the camera. Use Chrome on a phone, over https or localhost.');
    } else {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false })
        .then((s) => {
          if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
          stream.current = s;
          video.current.srcObject = s;
          video.current.play().catch(() => {});
        })
        .catch(() => setError('Camera access was blocked. Allow the camera for this site and try again.'));
    }
    let watch = null;
    if (gps && navigator.geolocation) {
      watch = navigator.geolocation.watchPosition(
        (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => setError((e) => e || 'Location is off. Turn it on so the photo can be stamped with GPS.'),
        { enableHighAccuracy: true, timeout: 15000 },
      );
    }
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      if (watch !== null) navigator.geolocation.clearWatch(watch);
    };
  }, [facing, gps]);

  const capture = () => {
    const v = video.current;
    if (!v?.videoWidth || !pos) return;
    setBusy(true);
    const scale = Math.min(1, 1280 / v.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(async (blob) => {
      try {
        await onCapture(blob, pos);
      } catch (e) {
        setError(e.message);
        setBusy(false);
      }
    }, 'image/jpeg', 0.85);
  };

  return (
    <Modal title={title} onClose={onClose}>
      <div className="vf">
        {/* The front camera is shown mirrored, like a mirror; the saved photo is not. */}
        <video ref={video} playsInline muted style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />
        <span className="rec">LIVE</span>
      </div>
      {gps && (
        <div className="mut sm">
          {pos ? `GPS ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : 'Getting your location…'} · the server's time is added when you capture.
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="btns">
        <button className="btn pri" onClick={capture} disabled={busy || !pos || !!error}>{busy ? 'Saving…' : 'Capture photo'}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
      {gps && <div className="mut sm">Choosing from the gallery isn't available. Every worker uses the live camera, so the proof is fair for everyone.</div>}
    </Modal>
  );
}
