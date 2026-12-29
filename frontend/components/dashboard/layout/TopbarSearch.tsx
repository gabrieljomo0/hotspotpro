"use client";

// The top bar's search: finds a router, a customer or a voucher in what this person may already see
// and opens its page. Ctrl/Cmd + K jumps to it, arrow keys pick, Enter opens, Esc closes.

import { useHolderName } from "../vouchers/voucherSide";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Router as RouterIcon, Search, Ticket, UserRound } from "lucide-react";

import { getUserId, userActionHref } from "../active-users/userLinks";
import { useDashboard } from "../context/DashboardContext";

type Hit = { key: string; title: string; detail: string; href: string; icon: typeof Search };
const EACH = 5;

export function TopbarSearch() {
  const { routers, users, vouchers } = useDashboard();
  const { holderOf } = useHolderName();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = query.trim().toLowerCase();
  const hits = useMemo<Hit[]>(() => {
    if (q.length < 2) return [];
    const has = (...values: (string | null | undefined)[]) => values.some((v) => (v ?? "").toLowerCase().includes(q));
    return [
      ...routers.filter((r) => has(r.name, r.ip)).slice(0, EACH).map((r) => ({
        key: `r-${r.ip}`, title: r.name, detail: "Router", href: `/dashboards/configuration/routers/${encodeURIComponent(r.ip)}`, icon: RouterIcon,
      })),
      ...users.filter((u) => getUserId(u) && has(u.phone, u.voucherUsername, u.macAddress)).slice(0, EACH).map((u) => ({
        key: `u-${getUserId(u)}`, title: getUserId(u), detail: `Customer · ${u.package}`, href: userActionHref(getUserId(u)), icon: UserRound,
      })),
      ...vouchers.filter((v) => has(v.code, v.redeemerPhone)).slice(0, EACH).map((v) => ({
        key: `v-${v.code}`, title: v.code, detail: `${holderOf(v) ? `Agent voucher, ${holderOf(v)}` : "Voucher"} · ${v.packageName} · ${v.status}`, href: `/dashboards/vouchers/usage/${encodeURIComponent(v.code)}`, icon: Ticket,
      })),
    ];
  }, [q, routers, users, vouchers, holderOf]);
  const picked = Math.min(at, Math.max(0, hits.length - 1));

  function go(hit: Hit | undefined) {
    if (!hit) return;
    setOpen(false);
    setQuery("");
    router.push(hit.href);
  }

  return (
    <div
      className="relative mr-3 hidden min-w-0 max-w-md flex-1 md:block"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    >
      <Search size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
      <input
        ref={input}
        type="search"
        data-testid="topbar-search"
        aria-label="Search routers, customers or vouchers"
        placeholder="Search routers, customers or vouchers"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setAt(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          else if (event.key === "Enter") go(hits[picked]);
          else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (hits.length) setAt((picked + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
          }
        }}
        className="h-12 w-full rounded-xl border border-line bg-surface pl-12 pr-20 text-sm text-ink outline-none transition focus:border-focus"
      />
      {!query && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted">
          CTRL + K
        </span>
      )}
      {open && q.length >= 2 && (
        <div data-testid="topbar-results" className="absolute inset-x-0 top-full z-40 mt-2 max-h-96 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-lg">
          {hits.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">Nothing found for “{query.trim()}”.</p>
          ) : (
            hits.map((hit, i) => (
              <button
                key={hit.key}
                type="button"
                onMouseEnter={() => setAt(i)}
                onClick={() => go(hit)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${i === picked ? "bg-soft" : ""}`}
              >
                <hit.icon size={16} className="shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">{hit.title}</span>
                  <span className="block truncate text-xs text-muted">{hit.detail}</span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
