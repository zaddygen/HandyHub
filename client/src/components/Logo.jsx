export default function Logo({ size = 38 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 46 46" aria-hidden="true">
      <rect width="46" height="46" rx="12" fill="#fffaf6" />
      <path d="M12 24 23 14l11 10v11H12z" fill="#e48a6f" />
      <path d="M20 35v-7h6v7" fill="#ffe08a" />
      <circle cx="33" cy="15" r="5" fill="#ffe08a" />
    </svg>
  );
}
