"use client";

// Vouchers in use: customers who have signed in at least once and still have time or data left, online or not.
// Built from the vouchers themselves; "online" is what the routers reported a moment ago.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { isUsedUp } from "@/components/dashboard/vouchers/usedUp";
import { formatBytes, formatLeft, voucherLeft } from "@/components/dashboard/vouchers/voucherLeft";

type Show = "All" | "Online" | "Offline";

export default function VouchersInUsePage() {
  const { vouchers, packages, routers, users, onlineCodes } = useDashboard();
  const [nowMs] = useState(() => Date.now());
  const [show, setShow] = useState<Show>("All");
  const [query, setQuery] = useState("");
  // Data per voucher from the routers' traffic reports (routers without cloud login), refreshed every 30 seconds.
  const [flowBytes, setFlowBytes] = useState<Record<string, number>>({});
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch("/api/reports/voucher-data", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => { if (!stop && body?.data) setFlowBytes(body.data); })
        .catch(() => undefined);
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 30_000);
    return () => { stop = true; clearTimeout(first); clearInterval(t); };
  }, []);

  const rows = useMemo(() => {
    const online = new Map<string, string>();
    for (const r of routers) {
      for (const u of r.liveUsers ?? []) online.set(u.toLowerCase(), r.name);
    }
    for (const u of users) {
      const at = routers.find((r) => r.ip === u.routerIp)?.name;
      if (at && u.voucherUsername && !online.has(u.voucherUsername.toLowerCase())) online.set(u.voucherUsername.toLowerCase(), at);
    }
    return vouchers
      .filter((v) => v.activatedAtMs && !isUsedUp(v, nowMs))
      .map((v) => {
        const pkg = packages.find((p) => p.name === v.packageName);
        const left = voucherLeft(v, pkg, nowMs, flowBytes[v.code.toLowerCase()] ?? 0);
        const router = online.get(v.code.toLowerCase()) ?? null;
        const firstRouter = routers.find((r) => r.ip === (v as { firstRouterIp?: string }).firstRouterIp)?.name ?? null;
        return { v, left, online: onlineCodes.has(v.code.toUpperCase()), router: router ?? firstRouter };
      })
      .sort((a, b) => Number(b.online) - Number(a.online) || (b.v.activatedAtMs ?? 0) - (a.v.activatedAtMs ?? 0));
  }, [vouchers, packages, routers, users, onlineCodes, nowMs, flowBytes]);

  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (show === "All" || (show === "Online") === r.online) &&
      (!q || [r.v.code, r.v.packageName, r.v.redeemerPhone ?? "", r.router ?? ""].some((s) => s.toLowerCase().includes(q))),
  );
  const onlineCount = rows.filter((r) => r.online).length;

  return (
    <section className="w-full">
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Vouchers in use
        <InfoTip label="About vouchers in use">
          Vouchers that have signed in at least once and still have time or data left: online now or offline. Open one to see
          when it was on and off, the sites it visited and the data used on each, and to act on it. Ones with nothing left
          are under Expired.
        </InfoTip>
      </h1>

      <UsersNavTabs />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-soft p-1" role="radiogroup" aria-label="Show">
          {(["All", "Online", "Offline"] as Show[]).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={show === s}
              data-testid={`in-use-${s.toLowerCase()}`}
              onClick={() => setShow(s)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${show === s ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
            >
              {s} <span className="font-normal text-faint">{s === "All" ? rows.length : s === "Online" ? onlineCount : rows.length - onlineCount}</span>
            </button>
          ))}
        </div>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
          <Search size={14} className="text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search code, phone, package or router" className="w-64 bg-transparent outline-none placeholder:text-faint" />
        </label>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface">
        {shown.length === 0 ? (
          <div className="px-5 py-14 text-center" data-testid="in-use-empty">
            <Wifi size={28} className="mx-auto text-faint" />
            <p className="mt-2 text-sm font-semibold text-ink">{rows.length === 0 ? "No vouchers in use" : "None match"}</p>
            <p className="mt-0.5 text-xs text-muted">Vouchers show here from their first sign-in until their time or data runs out.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm" data-testid="in-use-table">
              <thead className="bg-soft/40 text-[11px] font-bold uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-4 py-2.5">Voucher</th>
                  <th className="px-4 py-2.5">Now</th>
                  <th className="px-4 py-2.5">Package</th>
                  <th className="px-4 py-2.5">First login</th>
                  <th className="px-4 py-2.5">Time left</th>
                  <th className="px-4 py-2.5">Data used</th>
                  <th className="px-4 py-2.5">Data left</th>
                  <th className="px-4 py-2.5">Router</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {shown.map(({ v, left, online, router }) => (
                  <tr key={v.code}>
                    <td className="px-4 py-2.5">
                      <Link href={voucherUsageHref(v.code)} className="font-mono font-semibold text-ink hover:underline">{v.code}</Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${online ? "is-on" : "is-off"}`}>
                        <span className={`h-2 w-2 rounded-full ${online ? "is-on-dot" : "is-off-dot"}`} />
                        {online ? "Online" : "Offline"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{v.packageName}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted">
                      {new Date(v.activatedAtMs!).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{formatLeft(left.msLeft)}</td>
                    <td className="px-4 py-2.5 text-ink-2">{formatBytes(left.bytesUsed)}</td>
                    <td className="px-4 py-2.5 text-ink-2">{left.bytesCap === null ? "No limit" : formatBytes(left.bytesLeft)}</td>
                    <td className="px-4 py-2.5 text-ink-2">{router ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}
