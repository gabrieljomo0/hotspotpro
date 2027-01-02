"use client";

// One permission as a plain on/off switch: Allowed or Not allowed.

export function PermissionSwitch({
  label,
  allowed,
  locked = false,
  lockedNote = "(always on)",
  onToggle,
  testId,
  strong = false,
}: {
  label: string;
  allowed: boolean;
  locked?: boolean;
  lockedNote?: string;
  onToggle: () => void;
  testId?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className={`text-sm ${strong ? "font-bold text-ink" : "text-ink-2"}`}>
        {label}
        {locked && lockedNote && <span className="ml-2 text-[11px] font-semibold text-faint">{lockedNote}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={allowed}
        aria-label={label}
        data-testid={testId}
        disabled={locked}
        onClick={onToggle}
        className="flex shrink-0 items-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="relative h-5 w-9 rounded-full" style={{ background: allowed ? "#10b981" : "var(--hp-line-strong, #d4d4d4)" }}>
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface shadow ${allowed ? "left-[18px]" : "left-0.5"}`}
          />
        </span>
      </button>
    </div>
  );
}
