"use client";

// Small shared pieces for the super admin screens (same look as the rest of the app: solid
// white cards, slate text, one blue).

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TowerLoading } from "@/components/TowerLoader";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { platformMoney } from "@/lib/platformMoney";
import { dateTimeText, dayText } from "@/lib/dates";

/** What a page is for: shown behind the (i) next to the page name in the top bar, so the page itself
 *  starts straight with its content and the name is not repeated as a big heading. */
export function PageInfo({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the slot lives in the layout, found once mounted
    setSlot(document.getElementById("sa-page-info"));
  }, []);
  if (!slot) return null;
  return createPortal(
    <InfoTip label="What this page is for">
      <span className="block max-w-sm text-sm font-normal leading-6">{children}</span>
    </InfoTip>,
    slot,
  );
}

export async function api<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { message?: string }).message ?? `Request failed (${response.status})`);
  return data as T;
}

/** Loads a URL, and again every `everyMs` (default: 15 s) so the numbers stay current. */
export function useApi<T>(url: string, everyMs = 15000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<T>(url));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [url]);
  useEffect(() => {
    void load();
    if (!everyMs) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, everyMs);
    return () => clearInterval(timer);
  }, [load, everyMs]);
  return { data, error, reload: load };
}

const CODE: Record<string, string> = { "GH₵": "GHS" };
export function money(map: Record<string, number> | undefined) {
  const entries = Object.entries(map ?? {});
  if (entries.length === 0) return platformMoney(0);
  return entries
    .map(([cur, amount]) => platformMoney(amount, 2, CODE[cur] ?? cur))
    .join(" + ");
}
export function bytes(n: number | undefined) {
  const v = n ?? 0;
  if (v >= 1024 ** 4) return `${(v / 1024 ** 4).toFixed(2)} TB`;
  if (v >= 1024 ** 3) return `${(v / 1024 ** 3).toFixed(2)} GB`;
  if (v >= 1024 ** 2) return `${(v / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(v / 1024)} KB`;
}
/** A day and time in the business dashboards' style, e.g. 22 Dec 2026, 14:05. */
export function when(iso: string | null | undefined) {
  return dateTimeText(iso);
}
export function ago(iso: string | null | undefined) {
  if (!iso) return "never";
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "—";
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** A white box with an optional title. Its content gets an inner margin, except a table (which sits
 *  edge to edge) or when `flush` is passed because the content brings its own margins. */
export function Card({ title, subtitle, action, flush, children }: { title?: string; subtitle?: string; action?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:mb-6">
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 md:px-5 md:py-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-bold text-ink md:text-lg">{title}</h2>}
            {subtitle && <p className="text-xs text-muted md:text-sm">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? "" : "sa-card-body"}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface p-3.5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg md:p-5">
      <p className="text-xs font-medium text-muted md:text-sm">{label}</p>
      <p className="mt-1 break-words text-xl font-bold text-ink md:text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </div>
  );
}

export function Badge({ tone, children }: { tone: "green" | "red" | "amber" | "blue" | "grey"; children: ReactNode }) {
  const style = {
    green: "bg-emerald-100 text-emerald-700",
    red: "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-700",
    blue: "bg-blue-100 text-blue-700",
    grey: "bg-slate-100 text-slate-600",
  }[tone];
  return <span className={`inline-block whitespace-nowrap first-letter:uppercase rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{children}</span>;
}

/** A table on bigger screens; on phones each row becomes a small card with the column names as labels
 *  (globals.css → .sa-table), so no column or button is hidden off the side of the screen. */
export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: string }) {
  const ref = useRef<HTMLTableElement>(null);
  // Label every cell with its column name (rows come from the caller, so this runs after each render).
  useEffect(() => {
    ref.current?.querySelectorAll("tbody tr").forEach((row) => {
      Array.from(row.children).forEach((cell, i) => {
        if (head[i] && cell.getAttribute("data-label") !== head[i]) cell.setAttribute("data-label", head[i]);
      });
    });
  });
  return (
    <div className="sa-flush md:overflow-x-auto">
      <table ref={ref} className="sa-table w-full text-left text-sm md:min-w-[640px]">
        <thead className="bg-soft-2 text-xs text-muted">
          <tr>{head.map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <p className="px-5 py-8 text-sm text-muted">{empty}</p>}
    </div>
  );
}
export const Td = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <td className={`border-t border-line-soft px-4 py-2.5 text-ink-2 ${className}`}>{children}</td>
);

export function Loading({ error }: { error: string | null }) {
  if (!error) return <TowerLoading />;
  return <p className="py-10 text-center text-sm text-ink">{error}</p>;
}

/** One spreadsheet cell. Names are typed by strangers, so one that looks like a formula is kept as text. */
const cell = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(/^[=@\-\t\r]|^\+(?!\d+$)/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
/** Save rows (the first one is the headings) as a file any spreadsheet app opens. */
export function downloadCsv(rows: unknown[][], name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([`\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}`], { type: "text/csv" }));
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Back to the top of the page (the pages scroll inside the layout's box, not the window). */
export const scrollToTop = () => void setTimeout(() => document.getElementById("sa-scroll")?.scrollTo({ top: 0 }), 0);

export const inputClass =
  "w-full rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-focus";
export const primaryButton =
  "rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50";
export const quietButton =
  "rounded-lg border border-line-strong bg-surface px-4 py-2.5 text-sm font-bold text-ink-2 hover:bg-soft disabled:opacity-50";
export const dangerButton =
  "rounded-lg border border-red-200 bg-surface px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50";

// ---- Subscription and support (shared by Overview, Businesses and one business) ----

export type Subscription = {
  mode: "trial" | "paid" | "grace" | "locked" | "free";
  locked: boolean;
  untilMs: number;
  graceEndsMs: number;
  daysLeft: number;
  graceDaysLeft: number;
  /** Free because the super admin gave it free access. */
  given?: boolean;
  noRouters?: boolean;
  /** Flat fee: every router with its own date. */
  routers?: { id: string; name: string; mode: "trial" | "paid" | "grace" | "locked"; locked: boolean; untilMs: number; graceEndsMs: number }[] | null;
};
export type HelpReason = { code: string; text: string; urgent: boolean };
export type Owner = {
  id: string; name: string; email: string; phone: string; whatsapp: string; passwordPending: boolean; lastLoginAt: string | null; role: string;
} | null;

export function SubscriptionBadge({ sub, suspended }: { sub: Subscription; suspended?: boolean }) {
  if (suspended) return <Badge tone="red">Suspended</Badge>;
  if (sub.locked) return <Badge tone="red">Deactivated</Badge>;
  if (sub.mode === "free") return <Badge tone="green">{sub.given ? "Free access" : "Free"}</Badge>;
  if (sub.noRouters) return <Badge tone="blue">No router yet</Badge>;
  const off = sub.routers?.filter((r) => r.locked).length ?? 0;
  if (off > 0) return <Badge tone="amber">{off} of {sub.routers!.length} routers off</Badge>;
  if (sub.mode === "grace") return <Badge tone="amber">Grace · {sub.graceDaysLeft} d</Badge>;
  if (sub.mode === "trial") return <Badge tone={sub.daysLeft <= 7 ? "amber" : "blue"}>Trial · {sub.daysLeft} d</Badge>;
  return <Badge tone={sub.daysLeft <= 7 ? "amber" : "green"}>Paid · {sub.daysLeft} d</Badge>;
}

export const day = (ms: number) => (ms ? dayText(ms) : "—");

/** Digits for wa.me / tel: links. Local Ghana numbers (0…) become 233…. */
export function intlDigits(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`;
  return digits;
}

/** Call / WhatsApp / email buttons for an owner. */
export function ContactLinks({ owner, compact }: { owner: Owner; compact?: boolean }) {
  if (!owner) return <span className="text-faint">—</span>;
  const phone = owner.phone || owner.whatsapp;
  const wa = intlDigits(owner.whatsapp || owner.phone);
  const email = owner.email.includes("@") ? owner.email : "";
  const cls = compact
    ? "rounded-md border border-line px-2 py-1 text-xs font-semibold text-ink-2 hover:bg-soft"
    : "rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-bold text-ink-2 hover:bg-soft";
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {phone && <a className={cls} href={`tel:${/^0/.test(intlDigits(phone)) ? "" : "+"}${intlDigits(phone)}`}>Call</a>}
      {wa && !wa.startsWith("0") && <a className={cls} href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a>}
      {email && <a className={cls} href={`mailto:${email}`}>Email</a>}
    </span>
  );
}
