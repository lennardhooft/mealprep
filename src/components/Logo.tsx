/** Het logo: een mealprepbakje met een blaadje, op bladgroen. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#2D6A4A" />
      <path d="M18 14h28" stroke="#F2F1EB" strokeWidth="5" strokeLinecap="round" />
      <rect x="11.5" y="21.5" width="41" height="29" rx="7" fill="none" stroke="#F2F1EB" strokeWidth="5" />
      <path d="M27 21.5v29" stroke="#F2F1EB" strokeWidth="5" />
      <path d="M33.5 44.5c0-8.3 5.6-13.5 13.5-13.5 0 8.3-5.6 13.5-13.5 13.5z" fill="#9DCB86" />
    </svg>
  );
}
