// A small blinking light beside "Online" / "Offline": green when the router is online, red when not.
// The colours are set directly (not Tailwind red/emerald) because the dashboard theme maps those to black.
// Stays still for people who ask their device for reduced motion.
const GREEN = "#16a34a";
const RED = "#dc2626";

export function StatusLight({ online, size = 8, className = "" }: { online: boolean; size?: number; className?: string }) {
  const color = online ? GREEN : RED;
  return (
    <span
      data-testid="status-light"
      data-online={online ? "true" : "false"}
      aria-hidden
      className={`relative inline-flex shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="absolute inset-0 rounded-full opacity-60 animate-ping motion-reduce:animate-none" style={{ backgroundColor: color }} />
      <span className="hp-blink relative inline-flex h-full w-full rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}
