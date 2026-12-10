// A small blinking light beside "Online" / "Offline": green when the router is online, red when not.
// Stays still for people who ask their device for reduced motion.
export function StatusLight({ online, size = 8, className = "" }: { online: boolean; size?: number; className?: string }) {
  const color = online ? "bg-emerald-500" : "bg-red-500";
  return (
    <span
      data-testid="status-light"
      data-online={online ? "true" : "false"}
      aria-hidden
      className={`relative inline-flex shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <span className={`absolute inset-0 rounded-full ${color} opacity-60 animate-ping motion-reduce:animate-none`} />
      <span className={`relative inline-flex h-full w-full rounded-full ${color} hp-blink motion-reduce:animate-none`} />
    </span>
  );
}
