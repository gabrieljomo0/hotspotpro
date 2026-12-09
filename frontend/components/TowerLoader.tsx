// Loading signs. The tower picture was removed (owner's choice): pages and panels open directly with no
// loading picture. These stay as invisible "Loading…" notes for screen readers, so callers don't change.

export function TowerLoader({ label = "Loading" }: {
  size?: number;
  label?: string;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span role="status" aria-live="polite" className="sr-only">
      {label}…
    </span>
  );
}

/** Used where a page or panel is still loading: shows nothing. */
export function TowerLoading({ label = "Loading" }: { label?: string; className?: string }) {
  return <TowerLoader label={label} />;
}
