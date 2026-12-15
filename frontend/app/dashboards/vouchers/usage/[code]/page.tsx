"use client";

// Vouchers → one voucher's usage: data used, time online, sessions, devices, and the sites visited
// with the data and time spent on each (from the router's traffic flows and DNS lookups).

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDown, ArrowUp, Clock, Globe, Info, Laptop, Radio, RefreshCw, Search, Ticket,
} from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";

type Site = { site: string; kind: string; down: number; up: number; total: number; minutes: number; firstSeen: string; lastSeen: string; busiestHour: string | null };
type Session = { id: string; startedAt: string; endedAt: string | null; lastUpdate: string; online: boolean; seconds: number; down: number; up: number; mac: string | null; ip: string | null; router: string };
type Device = { mac: string; ip: string | null; router: string | null; firstSeen: string; lastSeen: string };
type Data = {
  code: string;
  found: boolean;
  voucher: { packageName: string; price: string | null; status: string; generatedAt: string; firstUsedAt: string | null; expiresAt: string | null; boundMac: string | null; phone: string | null } | null;
  totals: { down: number; up: number; seconds: number; sessions: number; sites: number; online: boolean };
  sessions: Session[];
  devices: Device[];
  sites: Site[];
  hourly: { hour: string; down: number; up: number }[];
  tracking: { router: string; lastReport: string; online: number; names: number }[];
  timeline?: Spell[];
  allowance?: { dataBytes: number | null; seconds: number | null; startsAt: string | null; endsAt: string | null };
};
type Spell = { on: string; off: string | null; lastSeen: string; online: boolean; router: string; bytes: number | null; bytesLeft: number | null };

const KIND: Record<string, string> = {
  video: "Video", social: "Social media", messaging: "Messaging & calls", music: "Music", games: "Games",
  betting: "Betting", updates: "Phone & app updates", other: "Website", unnamed: "No site name",
};

function bytes(n: number) {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 3 ? 2 : i === 0 ? 0 : 1)} ${units[i]}`;
}
function duration(seconds: number) {
  if (!seconds) return "0 min";
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.round((seconds % 3600) / 60);
  return [d && `${d} d`, h && `${h} h`, (m || (!d && !h)) && `${m} min`].filter(Boolean).join(" ");
}
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const hourLabel = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit" }) + "h";

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Activity; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <Icon size={18} className="text-ink" />
      <p className="mt-3 text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-faint">{hint}</p>}
    </div>
  );
}

function Panel({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <article className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h3 className="text-lg font-bold text-ink">{title}</h3>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}

/** Data per hour: one bar per hour, height = data used. Hover a bar for the numbers. */
function HourlyChart({ hourly }: { hourly: Data["hourly"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const last = hourly.slice(-72);
  const max = Math.max(1, ...last.map((h) => h.down + h.up));
  if (!last.length) return <p className="px-5 py-8 text-sm text-muted">No hourly data yet.</p>;
  const shown = hover === null ? null : last[hover];
  return (
    <div className="px-5 py-5">
      <div className="mb-2 h-5 text-sm text-ink-2">
        {shown ? (
          <span><strong className="text-ink">{hourLabel(shown.hour)}</strong>: {bytes(shown.down + shown.up)} ({bytes(shown.down)} down, {bytes(shown.up)} up)</span>
        ) : (
          <span className="text-faint">Hover a bar to see that hour.</span>
        )}
      </div>
      <div className="flex h-40 items-end gap-[2px] border-b border-line" onMouseLeave={() => setHover(null)}>
        {last.map((h, i) => (
          <div key={h.hour} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
            <div
              className={`w-full rounded-t-[4px] ${hover === i ? "bg-[#525252]" : "bg-primary"}`}
              style={{ height: `${Math.max(2, ((h.down + h.up) / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-faint">
        <span>{hourLabel(last[0].hour)}</span>
        <span>{hourLabel(last[last.length - 1].hour)}</span>
      </div>
    </div>
  );
}

// Real green for "online" (the theme turns Tailwind's green classes dark). Dark green on hover.
const ON = "#16a34a";
const ON_HOVER = "#15803d";

/** Each time the voucher was on (green) and off (grey), across its allowed time, with data per stretch. */
function OnOffPanel({ spells, allowance }: { spells: Spell[]; allowance: NonNullable<Data["allowance"]> }) {
  const [hover, setHover] = useState<number | null>(null);
  const [now] = useState(() => Date.now());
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
  const end = Math.max(lastEnd, ends !== null ? Math.min(ends, Math.max(now, lastEnd)) : lastEnd, start + 60_000);
  const pct = (t: number) => ((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100;
  const hasData = spells.some((sp) => sp.bytes !== null);

  // Rows: each "on" stretch, with the "off" gap before it.
  type Row = { kind: "on" | "off"; from: number; to: number; spell?: Spell; index?: number };
  const rows: Row[] = [];
  spells.forEach((sp, i) => {
    const from = Date.parse(sp.on);
    if (i > 0) {
      const prevEnd = endOf(spells[i - 1]);
      if (from - prevEnd > 60_000) rows.push({ kind: "off", from: prevEnd, to: from });
    }
    rows.push({ kind: "on", from, to: endOf(sp), spell: sp, index: i });
  });
  const lastSpell = spells[spells.length - 1];
  if (!lastSpell.online) rows.push({ kind: "off", from: endOf(lastSpell), to: ends !== null ? Math.min(ends, now) : now });
  const shown = hover === null ? null : spells[hover];
  const offTotal = rows.filter((r) => r.kind === "off").reduce((n, r) => n + Math.max(0, r.to - r.from), 0);

  return (
    <Panel
      title="On and off"
      subtitle={`${spells.length} time${spells.length === 1 ? "" : "s"} online · off for ${duration(Math.round(offTotal / 1000))} in all`}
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
            <span className="text-faint">Green: online. Grey: off. Hover a green part for its times.</span>
          )}
        </div>
        <div className="relative h-8 overflow-hidden rounded-[4px] bg-soft" onMouseLeave={() => setHover(null)}>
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
                    <span className="inline-flex items-center gap-1.5 text-ink-2"><span className="h-2.5 w-2.5 rounded-full bg-line" />Off</span>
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
      {!hasData && (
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
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/reports/voucher-usage?code=${encodeURIComponent(code)}`, { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.message ?? `Could not load (${r.status})`);
      setData(body as Data);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const sites = useMemo(() => {
    const q = siteQuery.trim().toLowerCase();
    return (data?.sites ?? []).filter((s) => !q || s.site.toLowerCase().includes(q) || (KIND[s.kind] ?? "").toLowerCase().includes(q));
  }, [data, siteQuery]);
  const siteTotal = Math.max(1, ...(data?.sites ?? []).map((s) => s.total));
  const kinds = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of data?.sites ?? []) m.set(s.kind, (m.get(s.kind) ?? 0) + s.total);
    const all = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([kind, total]) => ({ kind, total, share: total / all }));
  }, [data]);

  return (
    <section className="w-full">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <Ticket size={28} /> <span className="font-mono">{code}</span>
            {data?.totals.online && <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-sans text-xs font-bold text-emerald-700">Online now</span>}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {data?.voucher ? `${data.voucher.packageName} · ${data.voucher.status}` : "Voucher usage"} · data, time online, devices and sites visited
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
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat icon={Activity} label="Data used" value={bytes(data.totals.down + data.totals.up)} hint={`${bytes(data.totals.down)} down · ${bytes(data.totals.up)} up`} />
            <Stat icon={Clock} label="Time online" value={duration(data.totals.seconds)} hint={`${data.totals.sessions} session${data.totals.sessions === 1 ? "" : "s"}`} />
            <Stat icon={Globe} label="Sites visited" value={String(data.totals.sites)} hint={data.sites[0] ? `Most: ${data.sites[0].site}` : undefined} />
            <Stat icon={Laptop} label="Devices" value={String(data.devices.length)} hint={data.voucher?.boundMac ? `Locked to ${data.voucher.boundMac}` : undefined} />
            <Stat icon={Radio} label="First used" value={when(data.voucher?.firstUsedAt)} hint={data.voucher?.expiresAt ? `Ends ${when(data.voucher.expiresAt)}` : undefined} />
          </div>

          {data.voucher && (
            <div className="mb-6 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl border border-line bg-surface px-5 py-4 text-sm text-ink-2">
              <span>Package: <strong className="text-ink">{data.voucher.packageName}</strong>{data.voucher.price ? ` (${localizeAmountString(data.voucher.price)})` : ""}</span>
              <span>Status: <strong className="text-ink">{data.voucher.status}</strong></span>
              <span>Made: {when(data.voucher.generatedAt)}</span>
              {data.voucher.phone && <span>Phone: {data.voucher.phone}</span>}
            </div>
          )}

          {data.allowance && <OnOffPanel spells={data.timeline ?? []} allowance={data.allowance} />}

          <Panel
            title="Sites visited"
            subtitle="Data used and time spent on each site or app, biggest first."
            action={
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <input value={siteQuery} onChange={(e) => setSiteQuery(e.target.value)} placeholder="Search sites" className="h-9 w-44 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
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
            {data.sites.length === 0 ? (
              <div className="flex gap-3 px-5 py-6 text-sm text-ink-2">
                <Info size={18} className="mt-0.5 shrink-0" />
                <div>
                  <p>No sites recorded for this voucher yet.</p>
                  <p className="mt-1 text-muted">
                    Sites are recorded from the moment the router starts reporting them, after its next check-in. Earlier use
                    is not recorded. {data.tracking.length ? `Reporting now: ${data.tracking.map((t) => `${t.router} (${t.online} online)`).join(", ")}.` : "No router has reported yet."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-soft-2 text-xs text-muted">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Site or app</th>
                      <th className="px-5 py-3 font-semibold">Data</th>
                      <th className="px-5 py-3 font-semibold">Down / up</th>
                      <th className="px-5 py-3 font-semibold">Time on site</th>
                      <th className="px-5 py-3 font-semibold">First / last visit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sites.map((s) => (
                      <tr key={s.site} className="border-t border-line-soft">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-ink">{s.site}</p>
                          <p className="text-xs text-faint">{KIND[s.kind] ?? s.kind}</p>
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-ink">{bytes(s.total)}</p>
                          <div className="mt-1 h-1.5 w-32 rounded-full bg-soft">
                            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(2, (s.total / siteTotal) * 100)}%` }} />
                          </div>
                        </td>
                        <td className="px-5 py-3 text-ink-2">
                          <span className="inline-flex items-center gap-1"><ArrowDown size={12} />{bytes(s.down)}</span>{" "}
                          <span className="ml-2 inline-flex items-center gap-1"><ArrowUp size={12} />{bytes(s.up)}</span>
                        </td>
                        <td className="px-5 py-3 text-ink-2">{duration(s.minutes * 60)}</td>
                        <td className="px-5 py-3 text-xs text-ink-2">{when(s.firstSeen)}<br />{when(s.lastSeen)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="border-t border-line-soft px-5 py-3 text-xs text-faint">
              Site names come from the names the phone looked up through the router. Apps that use private DNS show as
              &ldquo;Unnamed&rdquo;. Time on site counts the minutes in which that site sent or received data.
            </p>
          </Panel>

          <Panel title="Data by hour" subtitle="Last 72 hours with use.">
            <HourlyChart hourly={data.hourly} />
          </Panel>

          <Panel title="Sessions" subtitle="Each time the voucher was signed in.">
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
                        <td className="px-5 py-3">{s.online ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Online</span> : when(s.endedAt ?? s.lastUpdate)}</td>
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

          <Panel title="Devices" subtitle="Phones and computers that used this voucher.">
            {data.devices.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted">No devices recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className="bg-soft-2 text-xs text-muted">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Device (MAC)</th>
                      <th className="px-5 py-3 font-semibold">Last address</th>
                      <th className="px-5 py-3 font-semibold">Router</th>
                      <th className="px-5 py-3 font-semibold">First seen</th>
                      <th className="px-5 py-3 font-semibold">Last seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.devices.map((d) => (
                      <tr key={`${d.mac}|${d.ip}`} className="border-t border-line-soft">
                        <td className="px-5 py-3 font-mono text-xs text-ink">{d.mac || "unknown"}</td>
                        <td className="px-5 py-3 font-mono text-xs text-ink-2">{d.ip ?? "—"}</td>
                        <td className="px-5 py-3 text-ink-2">{d.router ?? "—"}</td>
                        <td className="px-5 py-3 text-ink-2">{when(d.firstSeen)}</td>
                        <td className="px-5 py-3 text-ink-2">{when(d.lastSeen)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <p className="text-xs text-faint">
            <Link href="/dashboards/vouchers" className="font-semibold text-ink-2 hover:underline">All vouchers</Link>
          </p>
        </>
      )}
    </section>
  );
}
