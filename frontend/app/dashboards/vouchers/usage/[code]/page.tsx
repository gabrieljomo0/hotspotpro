"use client";

// Vouchers → one voucher's usage: data used, time online, sessions, devices, and the sites visited
// with the data and time spent on each (from the router's traffic flows and DNS lookups).

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDown, ArrowUp, Clock, Globe, Info, Laptop, Radio, RefreshCw, Search, Ticket,
} from "lucide-react";

import { BackLink } from "@/components/dashboard/shared/BackLink";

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
};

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
    <div className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
      <Icon size={18} className="text-[#1a1a1a]" />
      <p className="mt-3 text-xs font-semibold text-[#737373]">{label}</p>
      <p className="mt-1 text-xl font-bold text-[#1a1a1a]">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-[#a3a3a3]">{hint}</p>}
    </div>
  );
}

function Panel({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <article className="mb-6 overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e6e6e6] px-5 py-4">
        <div>
          <h3 className="text-lg font-bold text-[#1a1a1a]">{title}</h3>
          {subtitle && <p className="text-sm text-[#737373]">{subtitle}</p>}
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
  if (!last.length) return <p className="px-5 py-8 text-sm text-[#737373]">No hourly data yet.</p>;
  const shown = hover === null ? null : last[hover];
  return (
    <div className="px-5 py-5">
      <div className="mb-2 h-5 text-sm text-[#525252]">
        {shown ? (
          <span><strong className="text-[#1a1a1a]">{hourLabel(shown.hour)}</strong>: {bytes(shown.down + shown.up)} ({bytes(shown.down)} down, {bytes(shown.up)} up)</span>
        ) : (
          <span className="text-[#a3a3a3]">Hover a bar to see that hour.</span>
        )}
      </div>
      <div className="flex h-40 items-end gap-[2px] border-b border-[#e6e6e6]" onMouseLeave={() => setHover(null)}>
        {last.map((h, i) => (
          <div key={h.hour} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
            <div
              className={`w-full rounded-t-[4px] ${hover === i ? "bg-[#525252]" : "bg-[#1a1a1a]"}`}
              style={{ height: `${Math.max(2, ((h.down + h.up) / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-[#a3a3a3]">
        <span>{hourLabel(last[0].hour)}</span>
        <span>{hourLabel(last[last.length - 1].hour)}</span>
      </div>
    </div>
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
      <BackLink />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <Ticket size={28} /> <span className="font-mono">{code}</span>
            {data?.totals.online && <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-sans text-xs font-bold text-emerald-700">Online now</span>}
          </h2>
          <p className="mt-1 text-sm text-[#737373]">
            {data?.voucher ? `${data.voucher.packageName} · ${data.voucher.status}` : "Voucher usage"} · data, time online, devices and sites visited
          </p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); if (lookup.trim()) router.push(`/dashboards/vouchers/usage/${encodeURIComponent(lookup.trim())}`); }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a3a3a3]" />
            <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Another voucher code" className="h-10 w-52 rounded-lg border border-[#e6e6e6] bg-white pl-8 pr-3 text-sm outline-none focus:border-[#1a1a1a]" />
          </div>
          <button type="submit" className="h-10 rounded-lg bg-[#1a1a1a] px-4 text-sm font-bold text-white">Open</button>
          <button type="button" onClick={() => void load()} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#e6e6e6] bg-white">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </form>
      </div>

      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      {!data && !error && <p className="text-sm text-[#737373]">Loading…</p>}
      {data && !data.found && (
        <p className="mb-6 rounded-xl border border-[#e6e6e6] bg-white px-5 py-6 text-sm text-[#525252]">No voucher called <strong>{code}</strong>, and no usage recorded for it.</p>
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
            <div className="mb-6 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl border border-[#e6e6e6] bg-white px-5 py-4 text-sm text-[#525252]">
              <span>Package: <strong className="text-[#1a1a1a]">{data.voucher.packageName}</strong>{data.voucher.price ? ` (${data.voucher.price})` : ""}</span>
              <span>Status: <strong className="text-[#1a1a1a]">{data.voucher.status}</strong></span>
              <span>Made: {when(data.voucher.generatedAt)}</span>
              {data.voucher.phone && <span>Phone: {data.voucher.phone}</span>}
            </div>
          )}

          <Panel
            title="Sites visited"
            subtitle="Data used and time spent on each site or app, biggest first."
            action={
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a3a3a3]" />
                <input value={siteQuery} onChange={(e) => setSiteQuery(e.target.value)} placeholder="Search sites" className="h-9 w-44 rounded-lg border border-[#e6e6e6] bg-white pl-8 pr-3 text-sm outline-none focus:border-[#1a1a1a]" />
              </div>
            }
          >
            {kinds.length > 0 && (
              <div className="flex flex-wrap gap-2 border-b border-[#f4f4f4] px-5 py-3">
                {kinds.map((k) => (
                  <span key={k.kind} className="rounded-full border border-[#e6e6e6] px-3 py-1 text-xs text-[#525252]">
                    <strong className="text-[#1a1a1a]">{KIND[k.kind] ?? k.kind}</strong> {Math.round(k.share * 100)}% · {bytes(k.total)}
                  </span>
                ))}
              </div>
            )}
            {data.sites.length === 0 ? (
              <div className="flex gap-3 px-5 py-6 text-sm text-[#525252]">
                <Info size={18} className="mt-0.5 shrink-0" />
                <div>
                  <p>No sites recorded for this voucher yet.</p>
                  <p className="mt-1 text-[#737373]">
                    Sites are recorded from the moment the router starts reporting them, after its next check-in. Earlier use
                    is not recorded. {data.tracking.length ? `Reporting now: ${data.tracking.map((t) => `${t.router} (${t.online} online)`).join(", ")}.` : "No router has reported yet."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-[#f7f7f7] text-xs text-[#737373]">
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
                      <tr key={s.site} className="border-t border-[#f4f4f4]">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-[#1a1a1a]">{s.site}</p>
                          <p className="text-xs text-[#a3a3a3]">{KIND[s.kind] ?? s.kind}</p>
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-[#1a1a1a]">{bytes(s.total)}</p>
                          <div className="mt-1 h-1.5 w-32 rounded-full bg-[#f4f4f4]">
                            <div className="h-1.5 rounded-full bg-[#1a1a1a]" style={{ width: `${Math.max(2, (s.total / siteTotal) * 100)}%` }} />
                          </div>
                        </td>
                        <td className="px-5 py-3 text-[#525252]">
                          <span className="inline-flex items-center gap-1"><ArrowDown size={12} />{bytes(s.down)}</span>{" "}
                          <span className="ml-2 inline-flex items-center gap-1"><ArrowUp size={12} />{bytes(s.up)}</span>
                        </td>
                        <td className="px-5 py-3 text-[#525252]">{duration(s.minutes * 60)}</td>
                        <td className="px-5 py-3 text-xs text-[#525252]">{when(s.firstSeen)}<br />{when(s.lastSeen)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="border-t border-[#f4f4f4] px-5 py-3 text-xs text-[#a3a3a3]">
              Site names come from the names the phone looked up through the router. Apps that use private DNS show as
              &ldquo;Unnamed&rdquo;. Time on site counts the minutes in which that site sent or received data.
            </p>
          </Panel>

          <Panel title="Data by hour" subtitle="Last 72 hours with use.">
            <HourlyChart hourly={data.hourly} />
          </Panel>

          <Panel title="Sessions" subtitle="Each time the voucher was signed in.">
            {data.sessions.length === 0 ? (
              <p className="px-5 py-8 text-sm text-[#737373]">No sessions recorded. Sessions are recorded for routers that use cloud login (RADIUS).</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-[#f7f7f7] text-xs text-[#737373]">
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
                      <tr key={s.id} className="border-t border-[#f4f4f4]">
                        <td className="px-5 py-3 text-[#1a1a1a]">{when(s.startedAt)}</td>
                        <td className="px-5 py-3">{s.online ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Online</span> : when(s.endedAt ?? s.lastUpdate)}</td>
                        <td className="px-5 py-3 text-[#525252]">{duration(s.seconds)}</td>
                        <td className="px-5 py-3 text-[#525252]">{bytes(s.down)} / {bytes(s.up)}</td>
                        <td className="px-5 py-3 font-mono text-xs text-[#525252]">{s.mac ?? "—"}<br />{s.ip ?? ""}</td>
                        <td className="px-5 py-3 text-[#525252]">{s.router}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Devices" subtitle="Phones and computers that used this voucher.">
            {data.devices.length === 0 ? (
              <p className="px-5 py-8 text-sm text-[#737373]">No devices recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className="bg-[#f7f7f7] text-xs text-[#737373]">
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
                      <tr key={`${d.mac}|${d.ip}`} className="border-t border-[#f4f4f4]">
                        <td className="px-5 py-3 font-mono text-xs text-[#1a1a1a]">{d.mac || "unknown"}</td>
                        <td className="px-5 py-3 font-mono text-xs text-[#525252]">{d.ip ?? "—"}</td>
                        <td className="px-5 py-3 text-[#525252]">{d.router ?? "—"}</td>
                        <td className="px-5 py-3 text-[#525252]">{when(d.firstSeen)}</td>
                        <td className="px-5 py-3 text-[#525252]">{when(d.lastSeen)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <p className="text-xs text-[#a3a3a3]">
            <Link href="/dashboards/vouchers" className="font-semibold text-[#525252] hover:underline">All vouchers</Link>
          </p>
        </>
      )}
    </section>
  );
}
