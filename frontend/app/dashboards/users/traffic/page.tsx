"use client";

// Traffic analytics: which sites and apps use the data, and which vouchers use the most, Today or the last 7 days.
// From the routers' site reports (traffic flows matched to the names the phones looked up).

import { dataText as bytes } from "@/lib/dataSize";
import Link from "@/components/shared/AppLink";
import { useCallback, useEffect, useState } from "react";
import { Info, Search } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { usePortal } from "@/components/shared/portalView";
import { useCodeText } from "@/components/dashboard/vouchers/voucherRights";
import { TowerLoading } from "@/components/TowerLoader";

type Report = {
  range: "today" | "7d";
  totals: { bytes: number; sites: number; users: number; named: number | null };
  sites: { site: string; kind: string; bytes: number; users: number; minutes: number; share: number }[];
  users: { username: string; bytes: number; sites: number; share: number; router: string | null }[];
  routers: string[];
  tracking: { router: string; lastReport: string; online: number; names: number }[];
};

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

function Figure({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-faint">{hint}</p>
    </div>
  );
}

export default function TrafficAnalyticsPage() {
  const portal = usePortal();
  const { shown, usage, codeText } = useCodeText();
  const [range, setRange] = useState<"today" | "7d">("today");
  const [router, setRouter] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/reports/traffic?range=${range}${portal ? `&agent=${encodeURIComponent(portal.agent.id)}` : ""}${router ? `&router=${encodeURIComponent(router)}` : ""}`, { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.message ?? `Could not load (${r.status})`);
      setData(body as Report);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [range, router, portal]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const q = query.trim().toLowerCase();
  const sites = (data?.sites ?? []).filter((s) => !q || s.site.toLowerCase().includes(q));
  const top = Math.max(...(data?.sites ?? []).map((s) => s.share), 0.0001);

  return (
    <section className="w-full">
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Traffic analytics
        <InfoTip label="About traffic analytics">
          Data used by site and by voucher. Routers report the traffic and the names phones looked up, so sites show by name,
          not only by address. Apps that use private DNS show as unnamed. Updates every minute.
        </InfoTip>
      </h1>

      <UsersNavTabs />

      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      {!data && !error && <TowerLoading />}
      {data && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="traffic-figures">
            <Figure label="Data seen" value={bytes(data.totals.bytes)} hint={range === "today" ? "Today" : "Last 7 days"} />
            <Figure label="Sites" value={String(data.totals.sites)} hint="Different site names" />
            <Figure label="Users" value={String(data.totals.users)} hint="Vouchers that used data" />
            <Figure label="Named" value={data.totals.named === null ? "—" : pct(data.totals.named)} hint="Data with a site name" />
          </div>

          <div className="mb-5 flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-soft p-1" role="radiogroup" aria-label="Period">
              {([["today", "Today"], ["7d", "7 days"]] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={range === id}
                  data-testid={`traffic-range-${id}`}
                  onClick={() => setRange(id)}
                  className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${range === id ? "bg-primary text-on-primary" : "text-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select value={router} onChange={(e) => setRouter(e.target.value)} aria-label="Router" className="h-10 rounded-xl border border-line bg-surface px-3 text-sm">
              <option value="">All routers</option>
              {data.routers.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <label className="flex h-10 min-w-64 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm sm:max-w-sm">
              <Search size={14} className="text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a site" className="w-full bg-transparent outline-none placeholder:text-faint" />
            </label>
          </div>

          {data.totals.bytes === 0 ? (
            <div className="flex gap-3 rounded-2xl border border-line bg-surface px-5 py-6 text-sm text-ink-2">
              <Info size={18} className="mt-0.5 shrink-0" />
              <div>
                <p>No traffic recorded {range === "today" ? "today" : "in the last 7 days"} yet.</p>
                <p className="mt-1 text-muted">
                  {data.tracking.length
                    ? `Reporting now: ${data.tracking.map((t) => `${t.router} (${t.online} online)`).join(", ")}.`
                    : "No router has sent a site report yet. Routers start after their next check-in."}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-3">
              <article className="overflow-hidden rounded-2xl border border-line bg-surface lg:col-span-2">
                <h3 className="border-b border-line px-5 py-4 font-bold text-ink">Top sites</h3>
                <ul className="divide-y divide-line-soft" data-testid="traffic-sites">
                  {sites.slice(0, 60).map((s) => (
                    <li key={s.site} className="flex items-center gap-4 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">{s.site}</p>
                        <p className="text-xs text-faint">{s.users} user{s.users === 1 ? "" : "s"} · {pct(s.share)}</p>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-soft">
                          <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(1.5, (s.share / top) * 100)}%` }} />
                        </div>
                      </div>
                      <span className="shrink-0 font-semibold text-ink">{bytes(s.bytes)}</span>
                    </li>
                  ))}
                  {sites.length === 0 && <li className="px-5 py-6 text-sm text-muted">No site matches.</li>}
                </ul>
              </article>
              <article className="overflow-hidden rounded-2xl border border-line bg-surface">
                <h3 className="border-b border-line px-5 py-4 font-bold text-ink">Busiest users</h3>
                <ul className="divide-y divide-line-soft" data-testid="traffic-users">
                  {data.users.slice(0, 30).map((u) => (
                    <li key={u.username}>
                      <Link href={shown && usage ? voucherUsageHref(u.username) : "#"} aria-disabled={!(shown && usage)} className={`block px-5 py-3 ${shown && usage ? "hover:bg-soft" : "pointer-events-none"}`}>
                        <p className="font-mono font-semibold text-ink">{codeText(u.username)}</p>
                        <p className="text-xs text-faint">
                          {bytes(u.bytes)} · {u.sites} site{u.sites === 1 ? "" : "s"} · {pct(u.share)}
                          {u.router ? ` · ${u.router}` : ""}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          )}
        </>
      )}
    </section>
  );
}
