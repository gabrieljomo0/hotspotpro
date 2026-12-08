// The HotspotPro loading sign: a radio tower whose waves pulse outward, inner then outer.
// The animation lives in globals.css (.hp-tower). Colour follows the text colour.

export function TowerLoader({ size = 64, label = "Loading", showLabel = false, className = "" }: {
  size?: number;
  label?: string;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={`inline-flex flex-col items-center gap-3 text-ink ${className}`}>
      <svg
        className="hp-tower"
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        stroke="currentColor"
        strokeWidth={4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* waves: inner pair, then outer pair */}
        <path className="hp-wave hp-wave-1" d="M23.5 14.5a11 11 0 0 0 0 15" />
        <path className="hp-wave hp-wave-1" d="M40.5 14.5a11 11 0 0 1 0 15" />
        <path className="hp-wave hp-wave-2" d="M16.5 8a19.5 19.5 0 0 0 0 28" />
        <path className="hp-wave hp-wave-2" d="M47.5 8a19.5 19.5 0 0 1 0 28" />
        {/* antenna head */}
        <circle className="hp-tower-head" cx="32" cy="22" r="4" />
        {/* mast */}
        <path d="M32 26 23 56M32 26l9 30M26.5 44h11" />
      </svg>
      {showLabel ? <span className="text-sm font-medium text-muted">{label}…</span> : <span className="sr-only">{label}…</span>}
    </div>
  );
}

/** A centred tower for a page or panel that is still loading. */
export function TowerLoading({ label = "Loading", className = "py-12" }: { label?: string; className?: string }) {
  return (
    <div className={`flex w-full items-center justify-center ${className}`}>
      <TowerLoader size={56} label={label} showLabel />
    </div>
  );
}
