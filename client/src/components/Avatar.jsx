// Round profile picture; shows initials when there is no photo.
export default function Avatar({ name = '', photo, size = 40 }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  return photo
    ? <img className="av" src={photo} alt={`${name}'s profile picture`} style={style} />
    : <span className="av" aria-hidden="true" style={style}>{initials || '?'}</span>;
}
