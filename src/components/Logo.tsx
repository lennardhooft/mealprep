/** Het app-icoon: een meal-prep-bakje met vakken, in kobalt met een tomaatrode stip. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#2F5BEA" />
      <rect x="12" y="20" width="40" height="28" rx="7" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <path d="M32 20v28M32 34h20" stroke="#FFFFFF" strokeWidth="4" />
      <circle cx="22" cy="34" r="5" fill="#FF6B4A" />
      <path d="M18 14h28" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
