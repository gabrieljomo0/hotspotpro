// A small blinking light beside a router's or access point's status:
//   green  — working, data flowing (it pulses)
//   yellow — working, but needs attention soon (it pulses)
//   red    — a problem: offline or not answering (it pulses)
//   grey   — turned off, or nothing can be checked (still)
// The colours are set directly (not Tailwind red/emerald) because the dashboard theme maps those to black.
// Stays still for people who ask their device for reduced motion.
import { HEALTH_COLOR, type HealthLevel } from "./deviceHealth";

export function StatusLight({
  online,
  level,
  size = 8,
  className = "",
  title,
}: {
  online?: boolean;
  /** Overrides online: the full health light. */
  level?: HealthLevel;
  size?: number;
  className?: string;
  title?: string;
}) {
  const lv: HealthLevel = level ?? (online ? "good" : "problem");
  const color = HEALTH_COLOR[lv];
  return (
    <span
      data-testid="status-light"
      data-online={lv === "good" ? "true" : "false"}
      data-level={lv}
      aria-hidden={title ? undefined : true}
      title={title}
      className={`relative inline-flex shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {lv !== "off" && <span className="absolute inset-0 rounded-full opacity-60 animate-ping motion-reduce:animate-none" style={{ backgroundColor: color }} />}
      <span className={`${lv !== "off" ? "hp-blink " : ""}relative inline-flex h-full w-full rounded-full`} style={{ backgroundColor: color }} />
    </span>
  );
}

/** Light + label, with the reasons on hover. */
export function HealthTag({ level, label, reasons, size = 7, testId }: { level: HealthLevel; label: string; reasons?: string[]; size?: number; testId?: string }) {
  const bg = { good: "#ecfdf5", warning: "#fffbeb", problem: "#fef2f2", off: "#f3f4f6" }[level];
  const fg = { good: "#047857", warning: "#b45309", problem: "#b91c1c", off: "#6b7280" }[level];
  return (
    <span
      data-testid={testId ?? "health-tag"}
      data-level={level}
      title={reasons?.join("\n")}
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ background: bg, color: fg }}
    >
      <StatusLight level={level} size={size} />
      {label}
    </span>
  );
}
