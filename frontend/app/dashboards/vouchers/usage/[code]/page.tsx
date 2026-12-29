"use client";

// Vouchers → one voucher's usage: data used, time online, sessions, devices, and the sites visited
// with the data and time spent on each (from the router's traffic flows and DNS lookups).

import { HistoryPanel, type HistoryRow } from "@/components/dashboard/vouchers/usage/HistoryPanel";
import { dataText as bytes } from "@/lib/dataSize";
import { dayText } from "@/lib/dates";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown, ArrowUp, Ban, ChevronDown, Copy, Eye, EyeOff, Info, KeyRound, PauseCircle, PlugZap, Plus, RefreshCw, Repeat, Search, Ticket, Timer,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { useVoucherParts } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { AllowOtherPhone, OtherPhoneAllowed } from "@/components/dashboard/active-users/AllowOtherPhone";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { BalancePanel, type Balance } from "@/components/dashboard/vouchers/usage/BalancePanel";
import { UsageChart } from "@/components/dashboard/vouchers/usage/UsageChart";
import { duration } from "@/components/dashboard/vouchers/usage/time";
import { JoinedPanel, type Joined } from "@/components/dashboard/vouchers/usage/JoinedPanel";
import { DevicesPanel, type Device, type Opened } from "@/components/dashboard/vouchers/usage/DevicesPanel";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import type { SpeedLimit } from "@/components/dashboard/networkmap/flow";
import { VoucherSignal } from "@/components/dashboard/signal/VoucherSignal";
import { getUserId, userActionHref } from "@/components/dashboard/active-users/userLinks";

import { TowerLoading } from "@/components/TowerLoader";

type Site = { site: string; kind: string; down: number; up: number; total: number; minutes: number; firstSeen: string; lastSeen: string; busiestHour: string | null };
type Session = { id: string; startedAt: string; endedAt: string | null; lastUpdate: string; online: boolean; seconds: number; down: number; up: number; mac: string | null; ip: string | null; router: string };
type Data = {
  code: string;
  found: boolean;
  voucher: {
    packageName: string; price: string | null; status: string; generatedAt: string; firstUsedAt: string | null; expiresAt: string | null;
    boundMac: string | null; phone: string | null; password?: string | null; limitBy?: "days" | "data" | "both"; firstRouter?: string | null; removedAt?: string | null;
  } | null;
  totals: { down: number; up: number; seconds: number; sessions: number; sites: number; online: boolean };
  sessions: Session[];
  devices: Device[];
  limit?: SpeedLimit | null;
  /** The server's clock, in ms. */
  now?: number;
  finished?: { from: number; to: number }[];
  sites: Site[];
  tracking: { router: string; lastReport: string; online: number; names: number; sending?: boolean | null; lastTraffic?: string | null }[];
  timeline?: Spell[];
  siteHours?: SiteHour[];
  balance?: Balance | null;
  history?: HistoryRow[];
  joined?: Joined | null;
  opened?: Opened[];
  move?: { can: boolean; until: string | null; allowed: boolean } | null;
  allowance?: { dataBytes: number | null; seconds: number | null; startsAt: string | null; endsAt: string | null };
};
type SiteHour = { site: string; kind: string; hour: string; bytes: number; minutes: number };
type Spell = { on: string; off: string | null; lastSeen: string; online: boolean; router: string; bytes: number | null; bytesLeft: number | null };

const KIND: Record<string, string> = {
  video: "Video", social: "Social media", messaging: "Messaging & calls", music: "Music", games: "Games",
  betting: "Betting", updates: "Phone & app services", other: "Website", unnamed: "No site name",
};

const when = (iso: string | null | undefined) =>
  !iso ? "—" : Number.isNaN(Date.parse(iso)) ? iso : new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
/** A summary tile, softly tinted like the rest of the page's figures. */
function Tile({ label, value, hint, tint, testId }: { label: string; value: string; hint?: string; tint: string; testId?: string }) {
  return (
    <div className="rounded-2xl border border-line p-5" style={{ background: tint }} data-testid={testId}>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1.5 text-2xl font-bold text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}

function leftText(ms: number) {
  if (ms <= 0) return "Ended";
  return duration(Math.round(ms / 1000));
}

function Panel({ title, subtitle, children, action, fold }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode; /** Closed until opened; this device remembers it under this name. */ fold?: string }) {
  const [state, setState] = useRememberedChoice(`hotspotpro:voucher-panel-${fold ?? "none"}`, ["closed", "open"]);
  const open = !fold || state === "open";
  return (
    <article className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface">
      <div className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${open ? "border-b border-line" : ""}`}>
        <div>
          <h3 className="text-lg font-bold text-ink">{title}</h3>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        {action}
        {fold && <ShowHide open={open} onClick={() => setState(open ? "closed" : "open")} testId={`fold-${fold}`} />}
      </div>
      {open && children}
    </article>
  );
}

function ShowHide({ open, onClick, testId, what = "" }: { what?: string; open: boolean; onClick: () => void; testId: string }) {
  return (
    <button type="button" aria-expanded={open} data-testid={testId} onClick={onClick} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:bg-soft">
      {open ? "Hide" : "Show"}{what} <ChevronDown size={14} className={open ? "rotate-180" : ""} />
    </button>
  );
}

/** Not a visit: services the phone calls by itself, and addresses only touched in passing. */
const inBackground = (s: { kind: string; total: number }) => s.kind === "updates" || (s.kind !== "unnamed" && s.total < 50_000);

/** Why the list of sites is empty, from what the routers themselves say. */
function whyNoSites(data: Data): string {
  const last = data.timeline?.[data.timeline.length - 1]?.router;
  const t = data.tracking.find((x) => x.router === last) ?? data.tracking[0];
  if (data.sites.length) return "Choose a longer period to see earlier sites.";
  if (!t) return "No router has reported sites since the last restart. It starts when a customer is online.";
  if (t.lastTraffic) return "The router is sending its traffic. Sites show within a minute or two of the customer using the internet. Earlier use was not recorded.";
  if (t.sending) return `${t.router} is set to send its traffic, but nothing has arrived yet. It can take a few minutes.`;
  return `${t.router} is not sending its traffic yet. HotspotPro turns this on by itself at the router's next check-in.`;
}

// Real green for "online" (the theme turns Tailwind's green classes dark). Dark green on hover.
const ON = "#16a34a";
const ON_HOVER = "#15803d";
const OFF = "#ef4444";

/** Each time the voucher was on (green) and off (red), across its allowed time, with data per stretch. */
function OnOffPanel({ spells, allowance, now, finished }: { spells: Spell[]; allowance: NonNullable<Data["allowance"]>; now: number; /** Times it had run out and was not renewed yet. */ finished: { from: number; to: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [times, setTimes] = useRememberedChoice("hotspotpro:voucher-panel-times", ["closed", "open"]);
  const showTimes = times === "open";
  if (!spells.length) {
    return (
      <Panel title="On and off" subtitle="When this voucher was online and when it went off.">
        <p className="px-5 py-8 text-sm text-muted">Not online yet, or not since this was turned on. Routers report it from their next check-in.</p>
      </Panel>
    );
  }
  const endOf = (sp: Spell) => (sp.online ? now : Date.parse(sp.off ?? sp.lastSeen));
  const start = Math.min(Date.parse(spells[0].on), allowance.startsAt ? Date.parse(allowance.startsAt) : Infinity);
  const lastEnd = Math.max(...spells.map(endOf));
  const ends = allowance.endsAt ? Date.parse(allowance.endsAt) : null;
  // To the voucher's end when that is within a week from now (so the time still to come shows grey), else to now.
  const stop = ends !== null && ends <= now ? Math.max(ends, lastEnd) : Math.max(now, lastEnd); // red runs to here
  const end = Math.max(stop, ends !== null && ends > now && ends - now < 7 * 86_400_000 ? ends : stop, start + 60_000);
  const pct = (t: number) => ((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100;
  const hasData = spells.some((sp) => sp.bytes !== null);

  // Rows: each "on" stretch, with the "off" gap before it.
  type Row = { kind: "on" | "off" | "finished"; from: number; to: number; spell?: Spell; index?: number };
  const rows: Row[] = [];
  // Time away, without the part when the voucher had finished: the customer could not be online then.
  const away = (from: number, to: number) => {
    let at = from;
    for (const f of [...finished].sort((a, b) => a.from - b.from)) {
      const a = Math.max(f.from, at), b = Math.min(f.to, to);
      if (b <= a) continue;
      if (a - at > 60_000) rows.push({ kind: "off", from: at, to: a });
      rows.push({ kind: "finished", from: a, to: b });
      at = b;
    }
    // Under a minute is the phone signing in or connecting again.
    if (to - at > 60_000) rows.push({ kind: "off", from: at, to });
  };
  if (Date.parse(spells[0].on) > start) away(start, Date.parse(spells[0].on));
  spells.forEach((sp, i) => {
    const from = Date.parse(sp.on);
    if (i > 0) {
      away(endOf(spells[i - 1]), from);
    }
    rows.push({ kind: "on", from, to: endOf(sp), spell: sp, index: i });
  });
  const lastSpell = spells[spells.length - 1];
  if (!lastSpell.online) away(endOf(lastSpell), ends !== null ? Math.min(ends, now) : now);
  const shown = hover === null ? null : spells[hover];
  const offTotal = rows.filter((r) => r.kind === "off").reduce((n, r) => n + Math.max(0, r.to - r.from), 0);

  return (
    <Panel
      title="On and off"
      subtitle={`${spells.length} time${spells.length === 1 ? "" : "s"} online · off for ${duration(Math.round(offTotal / 1000))} in all`}
      action={<ShowHide open={showTimes} onClick={() => setTimes(showTimes ? "closed" : "open")} testId="fold-times" what=" times" />}
    >
      <div className="px-5 py-5" data-testid="voucher-onoff">
        <div className="mb-2 min-h-5 text-sm text-ink-2">
          {shown ? (
            <span>
              <strong className="text-ink">On</strong> {when(shown.on)} → {shown.online ? "still online" : when(shown.off ?? shown.lastSeen)} · {duration(Math.round((endOf(shown) - Date.parse(shown.on)) / 1000))}
              {shown.bytes !== null && <> · {bytes(shown.bytes)} used</>}
              {shown.bytesLeft !== null && <> · {bytes(shown.bytesLeft)} left</>}
              {" "}· {shown.router}
            </span>
          ) : (
            <span className="text-faint">Green: online. Red: off. Grey: {finished.length ? "finished before it was renewed, or " : ""}time still to come. Hover a green part for its times.</span>
          )}
        </div>
        <div className="relative h-8 overflow-hidden rounded-[4px] bg-soft" onMouseLeave={() => setHover(null)}>
          {/* Red: off. Left grey: finished and not renewed yet, or time still to come. */}
          {rows.filter((x) => x.kind === "off").map((x) => <div key={x.from} data-testid="onoff-off" className="absolute inset-y-0" style={{ left: `${pct(x.from)}%`, width: `${pct(x.to) - pct(x.from)}%`, background: OFF, opacity: 0.85 }} />)}
          {spells.map((sp, i) => (
            <div
              key={`${sp.on}-${i}`}
              onMouseEnter={() => setHover(i)}
              className="absolute inset-y-0"
              style={{ left: `${pct(Date.parse(sp.on))}%`, width: `max(3px, ${pct(endOf(sp)) - pct(Date.parse(sp.on))}%)`, background: hover === i ? ON_HOVER : ON }}
            />
          ))}
          {ends !== null && ends > now && ends <= end && (
            <div className="absolute inset-y-0 border-l-2 border-dashed border-ink-2" style={{ left: `${pct(now)}%` }} title="Now" />
          )}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-faint">
          <span>{when(new Date(start).toISOString())}</span>
          <span>{ends !== null && ends <= end ? `Ends ${when(allowance.endsAt)}` : when(new Date(end).toISOString())}</span>
        </div>
      </div>
      {showTimes && (
      <div className="overflow-x-auto border-t border-line-soft">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-soft-2 text-xs text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">State</th>
              <th className="px-5 py-3 font-semibold">From</th>
              <th className="px-5 py-3 font-semibold">To</th>
              <th className="px-5 py-3 font-semibold">For</th>
              <th className="px-5 py-3 font-semibold">Data used</th>
              <th className="px-5 py-3 font-semibold">Data left</th>
              <th className="px-5 py-3 font-semibold">Router</th>
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((r) => (
              <tr key={`${r.kind}-${r.from}`} className="border-t border-line-soft">
                <td className="px-5 py-3">
                  {r.kind === "on" ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink"><span className="h-2.5 w-2.5 rounded-full" style={{ background: ON }} />{r.spell?.online ? "Online now" : "On"}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-ink-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.kind === "off" ? OFF : "#a3a3a3" }} />{r.kind === "off" ? "Off" : "Finished"}</span>
                  )}
                </td>
                <td className="px-5 py-3 text-ink">{when(new Date(r.from).toISOString())}</td>
                <td className="px-5 py-3 text-ink-2">{r.kind === "on" && r.spell?.online ? "—" : when(new Date(r.to).toISOString())}</td>
                <td className="px-5 py-3 text-ink-2">{duration(Math.round(Math.max(0, r.to - r.from) / 1000))}</td>
                <td className="px-5 py-3 text-ink-2">{r.kind === "on" ? (r.spell?.bytes !== null && r.spell?.bytes !== undefined ? bytes(r.spell.bytes) : "—") : ""}</td>
                <td className="px-5 py-3 text-ink-2">{r.kind === "on" ? (r.spell?.bytesLeft !== null && r.spell?.bytesLeft !== undefined ? bytes(r.spell.bytesLeft) : "—") : ""}</td>
                <td className="px-5 py-3 text-ink-2">{r.kind === "on" ? r.spell?.router : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      {showTimes && !hasData && (
        <p className="border-t border-line-soft px-5 py-3 text-xs text-faint">
          Data for each stretch shows for routers that use cloud login (RADIUS). Times come from the router&apos;s report every few seconds.
        </p>
      )}
    </Panel>
  );
}

export default function VoucherUsagePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = decodeURIComponent(params.code ?? "");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState("");
  const [siteQuery, setSiteQuery] = useState("");
  const [showBackground, setShowBackground] = useState(false);
  const [siteRange, setSiteRange] = useState<"today" | "7d" | "all">("all");
  const [loading, setLoading] = useState(false);
  // When the report was last loaded: "time left" and Today / 7 days count from it.
  const [loadedAt, setLoadedAt] = useState(0);
  const [showPw, setShowPw] = useState(false);
  const { users, showToast, onlineCodes, outOfRange } = useDashboard();
  const parts = useVoucherParts(code);
  // Its live session on a router (if any): the actions (extend, top up, pause …) work on that.
  const activeUser = users.find((u) => u.voucherUsername.toLowerCase() === code.toLowerCase()) ?? null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/reports/voucher-usage?code=${encodeURIComponent(code)}`, { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.message ?? `Could not load (${r.status})`);
      setData(body as Data);
      setLoadedAt((body as Data).now ?? Date.now());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);
  // Live while the customer is online (every 10 seconds), otherwise every minute.
  // The same live answer as Active Users and Vouchers, so two pages never disagree.
  const isOnline = onlineCodes.has(code.toUpperCase());
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, isOnline ? 10_000 : 60_000);
    return () => clearInterval(t);
  }, [load, isOnline]);

  // Sites for the chosen range: from the per-hour rows (Today / 7 days), or all time.
  const rangedSites = useMemo(() => {
    if (!data) return [] as (Site & { hours: number })[];
    const rows = data.siteHours ?? [];
    if (siteRange === "all" || rows.length === 0) {
      const hoursBy = new Map<string, number>();
      for (const r of rows) hoursBy.set(r.site, (hoursBy.get(r.site) ?? 0) + 1);
      return data.sites.map((x) => ({ ...x, hours: hoursBy.get(x.site) ?? 0 }));
    }
    const since = siteRange === "7d" ? loadedAt - 7 * 86_400_000 : new Date(loadedAt).setHours(0, 0, 0, 0);
    const by = new Map<string, Site & { hours: number }>();
    for (const r of rows) {
      const t = Date.parse(r.hour);
      if (t < since - 3_600_000) continue;
      const cur = by.get(r.site) ?? { site: r.site, kind: r.kind, down: 0, up: 0, total: 0, minutes: 0, firstSeen: r.hour, lastSeen: r.hour, busiestHour: null, hours: 0 };
      cur.total += r.bytes;
      cur.minutes += r.minutes;
      cur.hours += 1;
      if (r.hour < cur.firstSeen) cur.firstSeen = r.hour;
      if (r.hour > cur.lastSeen) cur.lastSeen = r.hour;
      by.set(r.site, cur);
    }
    return [...by.values()].sort((x, y) => y.total - x.total);
  }, [data, siteRange, loadedAt]);
  const sites = useMemo(() => {
    const q = siteQuery.trim().toLowerCase();
    return rangedSites.filter((s) => !q || s.site.toLowerCase().includes(q) || (KIND[s.kind] ?? "").toLowerCase().includes(q));
  }, [rangedSites, siteQuery]);
  // What the phone and its apps fetch by themselves, apart from what the customer opened.
  const visited = sites.filter((s) => !inBackground(s)), background = sites.filter(inBackground);
  const siteCount = rangedSites.filter((x) => x.kind !== "unnamed" && !inBackground(x)).length;
  const rangeTotal = rangedSites.reduce((n, s) => n + s.total, 0) || 1;
  const ownUse = rangedSites.filter(inBackground).reduce((n, s) => n + s.total, 0);
  // Added to another voucher: its time and data are on that one.
  const addedTo = data?.joined && data.joined.holder.toLowerCase() !== code.toLowerCase() ? data.joined.holder : null;
  const share = addedTo ? data?.joined?.vouchers.find((v) => v.code.toLowerCase() === code.toLowerCase()) : undefined;
  const kinds = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of rangedSites) m.set(s.kind, (m.get(s.kind) ?? 0) + s.total);
    const all = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([kind, total]) => ({ kind, total, share: total / all }));
  }, [rangedSites]);

  return (
    <section className="w-full">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <Ticket size={28} /> <span className="font-mono">{code}</span>
            {data?.voucher && (isOnline || data.voucher.firstUsedAt) && <span className={`rounded-full px-2.5 py-1 font-sans text-xs font-bold ${isOnline ? "is-on-chip" : "is-off-chip"}`}>{isOnline ? "Online now" : outOfRange.has(code.toUpperCase()) ? "Out of range" : "Offline"}</span>}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {data?.voucher ? `${data.voucher.packageName} · ${data.voucher.removedAt ? `Removed from your list on ${dayText(data.voucher.removedAt)}` : addedTo ? `Used, added to ${addedTo}` : data.voucher.status}` : "Voucher usage"} · data, time online, devices and sites visited
          </p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); if (lookup.trim()) router.push(`/dashboards/vouchers/usage/${encodeURIComponent(lookup.trim())}`); }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Another voucher code" className="h-10 w-52 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
          </div>
          <button type="submit" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary">Open</button>
          <button type="button" onClick={() => void load()} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </form>
      </div>

      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      {!data && !error && <TowerLoading />}
      {data && !data.found && (
        <p className="mb-6 rounded-xl border border-line bg-surface px-5 py-6 text-sm text-ink-2">No voucher called <strong>{code}</strong>, and no usage recorded for it.</p>
      )}

      {data && data.found && (
        <>
          {(() => {
            const v = data.voucher;
            const used = data.totals.down + data.totals.up;
            const cap = data.allowance?.dataBytes ?? null;
            const nowMs = loadedAt;
            const ends = v?.expiresAt ? Date.parse(v.expiresAt) : null;
            const spells = data.timeline ?? [];
            const open = spells.find((t) => t.online);
            const lastSeen = spells.length ? spells[spells.length - 1].lastSeen : null;
            const tint = (c: string) => `color-mix(in srgb, ${c} 9%, var(--color-surface))`;
            const timeValue =
              v?.limitBy === "data" ? "No time limit" : ends !== null ? `${leftText(ends - nowMs)}${ends > nowMs ? " left" : ""}` : data.allowance?.seconds ? duration(data.allowance.seconds) : "—";
            const timeHint = v?.limitBy === "data" ? "Data only" : ends !== null ? `Ends ${when(v?.expiresAt)}` : v?.firstUsedAt ? undefined : "Not started yet";
            if (addedTo) {
              return (
                <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Tile label="Price" value={v?.price ? localizeAmountString(v.price) : "—"} hint={v?.packageName} tint={tint("#8b5cf6")} testId="usage-price" />
                  <Tile label="Time" value={share?.seconds ? duration(share.seconds) : "None"} hint={share?.time?.used != null ? `${duration(share.time.used)} used` : undefined} tint={tint("#3b82f6")} testId="usage-time" />
                  <Tile label="Data" value={share?.bytes ? bytes(share.bytes) : "No data limit"} hint={share?.data?.used != null ? `${bytes(share.data.used)} used` : undefined} tint={tint("#10b981")} testId="usage-data" />
                  <Tile label="Added to" value={addedTo} hint={share?.at ? when(new Date(share.at).toISOString()) : undefined} tint={tint("#d97706")} testId="usage-session" />
                </div>
              );
            }
            return (
              <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Tile label="Price" value={v?.price ? localizeAmountString(v.price) : "—"} hint={v?.packageName} tint={tint("#8b5cf6")} testId="usage-price" />
                <Tile label="Time" value={timeValue} hint={timeHint} tint={tint("#3b82f6")} testId="usage-time" />
                <Tile
                  label="Data used"
                  value={bytes(used)}
                  hint={cap !== null ? `${bytes(Math.max(0, cap - used))} remaining of ${bytes(cap)}` : v?.limitBy === "days" ? "Days only, no data limit" : "No data limit"}
                  tint={tint("#10b981")}
                  testId="usage-data"
                />
                <Tile
                  label="Session"
                  value={isOnline ? "Connected" : "Not connected"}
                  hint={isOnline ? (open ? `On ${open.router} since ${when(open.on)}` : "Online now") : lastSeen ? `Last online ${when(lastSeen)}` : "Not online yet"}
                  tint={tint(isOnline ? "#16a34a" : "#dc2626")}
                  testId="usage-session"
                />
              </div>
            );
          })()}

          {data.voucher && (
            <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface px-5 py-4 text-sm text-ink-2" data-testid="usage-login">
              <span className="inline-flex items-center gap-1.5">
                Username <strong className="font-mono text-ink">{data.code}</strong>
                <button type="button" aria-label="Copy username" onClick={() => void navigator.clipboard?.writeText(data.code).then(() => showToast("Username copied."))} className="text-faint hover:text-ink"><Copy size={13} /></button>
              </span>
              <span className="inline-flex items-center gap-1.5">
                Password{" "}
                {data.voucher.password ? (
                  <>
                    <strong className="font-mono text-ink">{showPw ? data.voucher.password : "••••••"}</strong>
                    <button type="button" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw((x) => !x)} className="text-faint hover:text-ink">{showPw ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                    <button type="button" aria-label="Copy password" onClick={() => void navigator.clipboard?.writeText(data.voucher!.password!).then(() => showToast("Password copied."))} className="text-faint hover:text-ink"><Copy size={13} /></button>
                  </>
                ) : (
                  <span className="text-faint">none (code only)</span>
                )}
              </span>
              {!addedTo && <span>First login <strong className="text-ink">{when(data.voucher.firstUsedAt)}</strong></span>}
              {data.voucher.firstRouter && <span>On <strong className="text-ink">{data.voucher.firstRouter}</strong></span>}
              <span>Status <strong className="text-ink">{addedTo ? `Used, added to ${addedTo}` : data.voucher.status}</strong></span>
              {data.voucher.boundMac && <span>Locked to <span className="font-mono">{data.voucher.boundMac}</span></span>}
              {data.voucher.phone && <span>Phone {data.voucher.phone}</span>}
              <span className="text-faint">Made {when(data.voucher.generatedAt)}</span>
            </div>
          )}

          {data.joined && <JoinedPanel joined={data.joined} code={data.code} phones={[...new Set(data.devices.map((d) => d.host || d.model).filter((x): x is string => !!x))]} onChanged={() => void load()} />}

          {!addedTo && <div className="mb-6 flex flex-wrap items-center gap-2" data-testid="usage-actions">
            {activeUser ? (
              ([
                ["extend-access", "Extend voucher", Timer],
                ["topup-data", "Top up data", Plus],
                ["change-package", "Change package", Repeat],
                ["reset-password", "Reset password", KeyRound],
                ["pause", "Pause / resume", PauseCircle],
                ["disconnect", "Disconnect", PlugZap],
                ["block", "Block", Ban],
              ] as const).filter(([action]) => (action !== "extend-access" || parts.time) && (action !== "topup-data" || parts.data)).map(([action, label, Icon]) => (
                <Link
                  key={action}
                  href={userActionHref(getUserId(activeUser), action)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold hover:bg-soft ${action === "disconnect" || action === "block" ? "text-red-600" : "text-ink-2"}`}
                >
                  <Icon size={14} /> {label}
                </Link>
              ))
            ) : (
              <p className="text-sm text-muted">Extend, top up, pause, disconnect and block show while this voucher has a session on a router.</p>
            )}
            {data.move?.can && !data.move.until && <AllowOtherPhone code={data.code} onDone={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-50" />}
            {data.move?.until && <OtherPhoneAllowed code={data.code} until={data.move.until} byBusiness={data.move.allowed} onDone={() => void load()} />}
          </div>}

          {(data.voucher?.firstUsedAt || data.devices.length > 0) && <DevicesPanel devices={data.devices.map((d) => ({ ...d, online: d.online && isOnline }))} limit={data.limit ?? null} opened={data.opened} />}

          {data.balance && data.voucher?.firstUsedAt && <BalancePanel balance={data.balance} />}
          {!!data.history?.length && <HistoryPanel rows={data.history} onChanged={() => void load()} />}

          {addedTo ? (
            <p className="mb-6 text-sm text-ink-2">Sites, signal and times online are with <Link href={`/dashboards/vouchers/usage/${encodeURIComponent(addedTo)}`} className="font-mono font-bold text-ink hover:underline">{addedTo}</Link>.</p>
          ) : (<>

          <UsageChart stretches={data.timeline ?? []} siteHours={(data.siteHours ?? []).filter((x) => x.kind !== "updates")} now={loadedAt} />

          {data.voucher?.firstUsedAt && <VoucherSignal code={data.code} />}

          {data.allowance && <OnOffPanel spells={data.timeline ?? []} allowance={data.allowance} now={loadedAt} finished={data.finished ?? []} />}

          <Panel
            title="Sites visited"
            subtitle={`${siteCount} site${siteCount === 1 ? "" : "s"} · data used on each, biggest first${isOnline ? " · live" : ""}`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-lg bg-soft p-0.5" role="radiogroup" aria-label="Sites range">
                  {([["today", "Today"], ["7d", "7 days"], ["all", "All"]] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={siteRange === id}
                      data-testid={`sites-range-${id}`}
                      onClick={() => setSiteRange(id)}
                      className={`rounded-md px-3 py-1 text-sm font-semibold ${siteRange === id ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input value={siteQuery} onChange={(e) => setSiteQuery(e.target.value)} placeholder="Search sites" className="h-9 w-44 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
                </div>
              </div>
            }
          >
            {kinds.length > 0 && (
              <div className="flex flex-wrap gap-2 border-b border-line-soft px-5 py-3">
                {kinds.map((k) => (
                  <span key={k.kind} className="rounded-full border border-line px-3 py-1 text-xs text-ink-2">
                    <strong className="text-ink">{KIND[k.kind] ?? k.kind}</strong> {Math.round(k.share * 100)}% · {bytes(k.total)}
                  </span>
                ))}
              </div>
            )}
            {ownUse > 0 && (
              <p className="border-b border-line-soft px-5 py-3 text-sm text-ink-2" data-testid="own-use">
                About <strong className="text-ink">{bytes(ownUse)}</strong> of this was used by the phone itself, not by browsing: app updates, messages, backups and checks. It starts as soon as the phone is signed in.
              </p>
            )}
            {rangedSites.length === 0 ? (
              <div className="flex gap-3 px-5 py-6 text-sm text-ink-2">
                <Info size={18} className="mt-0.5 shrink-0" />
                <div>
                  <p>{data.sites.length ? "No sites in this period." : "No sites recorded for this voucher yet."}</p>
                  <p className="mt-1 text-muted" data-testid="sites-why">{whyNoSites(data)}</p>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-line-soft" data-testid="usage-sites">
                {(showBackground ? [...visited, ...background] : visited).map((s) => (
                  <li key={s.site} className="flex items-center gap-4 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{s.site}</p>
                      <p className="text-xs text-faint">
                        {KIND[s.kind] ?? s.kind}
                        {s.hours > 0 && ` · used in ${s.hours} hour${s.hours === 1 ? "" : "s"}`} · {duration(s.minutes * 60)} on it · {Math.round((s.total / rangeTotal) * 100)}% · last {when(s.lastSeen)}
                      </p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-soft">
                        <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(1.5, (s.total / rangeTotal) * 100)}%` }} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold text-ink">{bytes(s.total)}</p>
                      {siteRange === "all" && (s.down || s.up) ? (
                        <p className="text-[11px] text-faint">
                          <ArrowDown size={10} className="inline" />{bytes(s.down)} <ArrowUp size={10} className="inline" />{bytes(s.up)}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3 text-sm text-ink-2">
              {background.length > 0 && <button type="button" aria-expanded={showBackground} data-testid="sites-background" onClick={() => setShowBackground((x) => !x)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft">{showBackground ? "Hide" : "Show"} {background.length} used in the background ({bytes(background.reduce((n, s) => n + s.total, 0))})</button>}
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">How sites are found <InfoTip label="How sites are found">The router reports every address the phone sent data to, and the names the phone looked up. Phones and apps also call services by themselves, such as notifications, updates and adverts: those are kept apart as &ldquo;used in the background&rdquo;. When the name was hidden, or one address belongs to several sites, it shows as unnamed instead of guessing. Time counts the minutes in which a site sent or received data.</InfoTip></span>
            </div>
          </Panel>

          <Panel title="Sessions" subtitle={`${data.totals.sessions} time${data.totals.sessions === 1 ? "" : "s"} signed in`} fold="sessions">
            {data.sessions.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted">No sessions recorded. Sessions are recorded for routers that use cloud login (RADIUS).</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-soft-2 text-xs text-muted">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Started</th>
                      <th className="px-5 py-3 font-semibold">Ended</th>
                      <th className="px-5 py-3 font-semibold">Time</th>
                      <th className="px-5 py-3 font-semibold">Data (down / up)</th>
                      <th className="px-5 py-3 font-semibold">Device</th>
                      <th className="px-5 py-3 font-semibold">Router</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sessions.map((s) => (
                      <tr key={s.id} className="border-t border-line-soft">
                        <td className="px-5 py-3 text-ink">{when(s.startedAt)}</td>
                        <td className="px-5 py-3">{s.online ? <span className="rounded-full px-2 py-0.5 text-xs font-bold is-on-chip">Online</span> : when(s.endedAt ?? s.lastUpdate)}</td>
                        <td className="px-5 py-3 text-ink-2">{duration(s.seconds)}</td>
                        <td className="px-5 py-3 text-ink-2">{bytes(s.down)} / {bytes(s.up)}</td>
                        <td className="px-5 py-3 font-mono text-xs text-ink-2">{s.mac ?? "—"}<br />{s.ip ?? ""}</td>
                        <td className="px-5 py-3 text-ink-2">{s.router}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          </>)}

          <p className="text-xs text-faint">
            <Link href="/dashboards/vouchers" className="font-semibold text-ink-2 hover:underline">All vouchers</Link>
          </p>
        </>
      )}
    </section>
  );
}
