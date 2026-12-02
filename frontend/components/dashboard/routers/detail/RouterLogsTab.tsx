"use client";

// Everything happening on one router: its own log (System → Log in WinBox), sent to HotspotPro with each
// check-in, together with HotspotPro's events for it (commands sent and whether they worked, times it
// went offline). Refreshes by itself.

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, Info, Pause, Play, RefreshCw, Search, ScrollText, XCircle } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";

type RouterLine = { kind: "router"; at: string; time: string; topics: string; message: string };
type Event = { kind: "hotspotpro"; at: string; level: "info" | "warning" | "error"; message: string };
type Row = (RouterLine | Event) & { level: "info" | "warning" | "error" };

const FILTERS = [
  { id: "all", label: "Everything" },
  { id: "problems", label: "Errors & warnings" },
  { id: "hotspot", label: "Logins (hotspot)" },
  { id: "dhcp", label: "DHCP" },
  { id: "wireless", label: "Wi-Fi" },
  { id: "system", label: "System" },
  { id: "hotspotpro", label: "HotspotPro" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

function levelOf(topics: string): Row["level"] {
  if (/\b(error|critical)\b/.test(topics)) return "error";
  if (/\bwarning\b/.test(topics)) return "warning";
  return "info";
}

function matches(row: Row, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "problems") return row.level !== "info";
  if (filter === "hotspotpro") return row.kind === "hotspotpro";
  if (row.kind !== "router") return false;
  const t = row.topics;
  if (filter === "hotspot") return /\bhotspot\b/.test(t);
  if (filter === "dhcp") return /\bdhcp\b/.test(t);
  if (filter === "wireless") return /\b(wireless|wifi|wlan|caps)\b/.test(t);
  return /\b(system|account|script|interface|firewall|critical)\b/.test(t);
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function RouterLogsTab({ router }: { router: RouterInfo }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [lastCheckIn, setLastCheckIn] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [paused, setPaused] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/routers/logs?ip=${encodeURIComponent(router.ip)}`, { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as { log?: RouterLine[]; events?: Event[]; lastCheckIn?: string | null; message?: string };
      if (!response.ok) {
        setError(data.message ?? "Could not load the router's log.");
        return;
      }
      const merged: Row[] = [
        ...(data.log ?? []).map((l) => ({ ...l, level: levelOf(l.topics) })),
        ...(data.events ?? []).map((e) => ({ ...e })),
      ].sort((a, b) => b.at.localeCompare(a.at));
      setRows(merged);
      setLastCheckIn(data.lastCheckIn ?? null);
      setCheckedAt(Date.now());
      setError("");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoaded(true);
    }
  }, [router.ip]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    if (paused) return () => clearTimeout(first);
    const timer = setInterval(() => void load(), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, paused]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => matches(r, filter) && (!q || r.message.toLowerCase().includes(q) || (r.kind === "router" && r.topics.includes(q))));
  }, [rows, filter, query]);

  const counts = useMemo(
    () => ({ errors: rows.filter((r) => r.level === "error").length, warnings: rows.filter((r) => r.level === "warning").length, router: rows.filter((r) => r.kind === "router").length }),
    [rows],
  );

  function download() {
    const text = shown
      .map((r) => (r.kind === "router" ? `${when(r.at)}\t[router ${r.time}]\t${r.topics}\t${r.message}` : `${when(r.at)}\t[HotspotPro]\t${r.level}\t${r.message}`))
      .join("\n");
    const url = URL.createObjectURL(new Blob([text + "\n"], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${router.name.replace(/[^A-Za-z0-9-]+/g, "-")}-log.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const online = lastCheckIn ? checkedAt - Date.parse(lastCheckIn) < 60_000 : false;

  return (
    <div data-testid="router-logs" className="space-y-4">
      <section className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#1a1a1a]">
              <ScrollText size={17} /> Router logs
            </h3>
            <p className="mt-1 max-w-2xl text-sm text-[#737373]">
              Everything happening on {router.name}: logins and logouts, DHCP, Wi-Fi, system messages and errors from the router&apos;s own log
              (System → Log in WinBox), plus HotspotPro&apos;s commands and times the router went offline. New lines arrive with each check-in.
            </p>
            <p className="mt-2 text-xs font-semibold">
              {lastCheckIn ? (
                <span className={online ? "text-[#15803d]" : "text-[#b45309]"}>
                  {online ? "● Router is checking in" : "● Router is not checking in"} · last check-in {when(lastCheckIn)}
                </span>
              ) : (
                <span className="text-[#a3a3a3]">The router has not checked in yet.</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPaused((p) => !p)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e6e6] px-3 py-2 text-xs font-semibold text-[#525252] hover:bg-[#f7f7f7]">
              {paused ? <Play size={13} /> : <Pause size={13} />} {paused ? "Resume live" : "Pause"}
            </button>
            <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e6e6] px-3 py-2 text-xs font-semibold text-[#525252] hover:bg-[#f7f7f7]">
              <RefreshCw size={13} /> Refresh
            </button>
            <button type="button" disabled={shown.length === 0} onClick={download} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e6e6] px-3 py-2 text-xs font-semibold text-[#525252] hover:bg-[#f7f7f7] disabled:opacity-40">
              <Download size={13} /> Download
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md">
          <div className="rounded-xl bg-[#fef2f2] p-3">
            <p className="text-lg font-black text-[#b91c1c]">{counts.errors}</p>
            <p className="text-xs font-semibold text-[#b91c1c]">Errors</p>
          </div>
          <div className="rounded-xl bg-[#fffbeb] p-3">
            <p className="text-lg font-black text-[#b45309]">{counts.warnings}</p>
            <p className="text-xs font-semibold text-[#b45309]">Warnings</p>
          </div>
          <div className="rounded-xl bg-[#f7f7f7] p-3">
            <p className="text-lg font-black text-[#1a1a1a]">{counts.router}</p>
            <p className="text-xs font-semibold text-[#525252]">Router lines</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#e6e6e6] bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`log-filter-${f.id}`}
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filter === f.id ? "bg-[#1a1a1a] text-white" : "bg-[#f4f4f4] text-[#525252] hover:bg-[#e6e6e6]"}`}
            >
              {f.label}
            </button>
          ))}
          <label className="ml-auto flex min-w-[220px] items-center gap-2 rounded-xl border border-[#e6e6e6] px-3 py-2">
            <Search size={14} className="text-[#a3a3a3]" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the log (voucher, MAC, IP…)" className="w-full text-sm outline-none" />
          </label>
        </div>

        {error && <p className="mt-3 text-sm font-semibold text-[#b91c1c]">{error}</p>}
        {!loaded && <p className="mt-6 text-center text-sm text-[#a3a3a3]">Loading the log…</p>}
        {loaded && !error && shown.length === 0 && (
          <p className="mt-6 text-center text-sm text-[#a3a3a3]">
            {rows.length === 0 ? "No log lines yet. They arrive within a few seconds of the router's next check-in." : "Nothing matches this filter."}
          </p>
        )}

        {shown.length > 0 && (
          <div className="mt-3 max-h-[600px] overflow-auto rounded-xl border border-[#f4f4f4]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#f7f7f7] text-[#525252]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Time</th>
                  <th className="px-3 py-2 font-semibold">From</th>
                  <th className="px-3 py-2 font-semibold">Topics</th>
                  <th className="px-3 py-2 font-semibold">Message</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {shown.map((r, i) => (
                  <tr
                    key={`${r.at}-${i}`}
                    data-testid="log-row"
                    className={`border-t border-[#f4f4f4] align-top ${r.level === "error" ? "bg-[#fef2f2]" : r.level === "warning" ? "bg-[#fffbeb]" : ""}`}
                  >
                    <td className="whitespace-nowrap px-3 py-1.5 text-[#525252]" title={r.kind === "router" ? `Router clock: ${r.time}` : undefined}>
                      {when(r.at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5">
                      {r.kind === "router" ? (
                        <span className="rounded bg-[#f4f4f4] px-1.5 py-0.5 font-sans font-semibold text-[#525252]">Router</span>
                      ) : (
                        <span className="rounded bg-[#eff6ff] px-1.5 py-0.5 font-sans font-semibold text-[#1d4ed8]">HotspotPro</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-[#737373]">
                      <span className="inline-flex items-center gap-1">
                        {r.level === "error" ? <XCircle size={12} className="text-[#b91c1c]" /> : r.level === "warning" ? <AlertTriangle size={12} className="text-[#b45309]" /> : <Info size={12} className="text-[#a3a3a3]" />}
                        {r.kind === "router" ? r.topics : r.level}
                      </span>
                    </td>
                    <td className="break-all px-3 py-1.5 text-[#1a1a1a]">{r.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-[#a3a3a3]">
          HotspotPro keeps the newest 300 router lines. The router itself keeps about 1,000 in memory and starts a fresh log after a reboot.
        </p>
      </section>
    </div>
  );
}
