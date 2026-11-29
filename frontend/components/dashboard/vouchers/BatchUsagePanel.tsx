"use client";

// Usage stats for ONE voucher batch (next to the sales panel): how many vouchers have been used to
// log in, how many are online right now, finished, never used, total data and total time online.
// Online times come from the server's voucher presence log; data from each voucher's usage.

import { useEffect, useMemo, useState } from "react";
import { Activity, Clock, Database, Users } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { VoucherBatch } from "@/components/dashboard/shared/types";

type Interval = { from: number; to: number | null; router: string };

export function useVoucherPresence() {
  const [presence, setPresence] = useState<Record<string, Interval[]>>({});
  const [now, setNow] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/state/voucherPresence", { credentials: "same-origin", cache: "no-store" });
        const body = res.ok ? ((await res.json()) as { value?: Record<string, Interval[]> }) : null;
        if (alive) setPresence(body?.value ?? {});
      } catch {
        /* keep the last copy */
      }
      if (alive) setNow(Date.now());
    };
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 20_000);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  return { presence, now };
}

export function fmtBytes(n: number) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n > 0) return `${Math.round(n / 1024)} KB`;
  return "0";
}

export function fmtLength(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

export function BatchUsagePanel({ batch }: { batch: VoucherBatch }) {
  const { vouchers, routers } = useDashboard();
  const { presence, now } = useVoucherPresence();

  const s = useMemo(() => {
    const mine = vouchers.filter((v) => v.batchId === batch.id);
    // Logged in and on the Wi-Fi (devices with Wi-Fi off count as offline).
    const live = new Set(routers.flatMap((r) => { const away = new Set(((r as { awayUsers?: string[] }).awayUsers ?? []).map((u) => u.toUpperCase())); return (r.liveUsers ?? []).map((u) => u.toUpperCase()).filter((u) => !away.has(u)); }));
    const loggedIn = mine.filter((v) => v.activatedAtMs);
    const online = mine.filter((v) => live.has(v.code.toUpperCase()));
    const finished = mine.filter((v) => v.status === "Expired" || (v.expiresAtMs && now && v.expiresAtMs <= now));
    const neverUsed = mine.filter((v) => !v.activatedAtMs && v.status !== "Expired");
    const data = mine.reduce((n, v) => n + (v.bytesUsed ?? 0), 0);
    const onlineMs = mine.reduce(
      (n, v) => n + (presence[v.code.toUpperCase()] ?? []).reduce((m, i) => m + Math.max(0, (i.to ?? now) - i.from), 0),
      0,
    );
    const lastLogin = loggedIn.reduce((m, v) => Math.max(m, v.activatedAtMs ?? 0), 0);
    return { total: mine.length, loggedIn: loggedIn.length, online: online.length, finished: finished.length, neverUsed: neverUsed.length, data, onlineMs, lastLogin };
  }, [vouchers, routers, presence, now, batch.id]);

  const cards = [
    { icon: <Activity size={15} />, label: "Online now", value: String(s.online), note: `of ${s.loggedIn} used` },
    { icon: <Users size={15} />, label: "Used to log in", value: `${s.loggedIn} / ${s.total}`, note: `${s.neverUsed} never used · ${s.finished} finished` },
    { icon: <Database size={15} />, label: "Data used", value: fmtBytes(s.data), note: s.loggedIn ? `${fmtBytes(s.data / s.loggedIn)} per used voucher` : "No usage yet" },
    { icon: <Clock size={15} />, label: "Time online", value: fmtLength(s.onlineMs), note: s.lastLogin ? `Last first-login ${new Date(s.lastLogin).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Nobody has logged in yet" },
  ];

  return (
    <section data-testid="batch-usage" className="mb-6 rounded-2xl bg-white p-6">
      <h3 className="text-base font-bold text-[#1a1a1a]">Usage stats</h3>
      <p className="mb-4 text-xs text-[#737373]">How this batch is being used on the Wi-Fi. Updates every 20 seconds.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-[#f4f4f4] p-4">
            <p className="flex items-center gap-1.5 text-xs text-[#737373]">
              {c.icon}
              {c.label}
            </p>
            <p className="mt-1 text-xl font-black text-[#1a1a1a]">{c.value}</p>
            <p className="mt-0.5 text-xs text-[#a3a3a3]">{c.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
