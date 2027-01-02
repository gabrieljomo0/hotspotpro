import Link from "@/components/shared/AppLink";
import type { LucideIcon } from "lucide-react";

/** One small number card at the top of the dashboard: icon and name on one line, the number, then a short detail. */
export function StatCard({ href, icon: Icon, label, value, children, tint = "bg-tint", title, testId, valueTestId }: { href?: string; icon: LucideIcon; label: string; value: React.ReactNode; children?: React.ReactNode; tint?: string; title?: string; testId?: string; valueTestId?: string }) {
  const look = "block min-w-0 rounded-xl border border-line bg-surface px-3.5 py-3 shadow-[0_4px_14px_rgba(26,26,26,0.05)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md";
  const inside = (
    <>
      <span className="flex items-center gap-2">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink ${tint}`}><Icon size={15} /></span>
        <span className="min-w-0 truncate text-xs font-medium text-muted" title={label}>{label}</span>
      </span>
      <span className="mt-1.5 block truncate text-xl font-bold leading-tight" data-testid={valueTestId}>{value}</span>
      <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">{children}</span>
    </>
  );
  return href ? <Link href={href} title={title} data-testid={testId ?? "stat-card"} className={look}>{inside}</Link> : <article data-testid={testId ?? "stat-card"} className={look}>{inside}</article>;
}
