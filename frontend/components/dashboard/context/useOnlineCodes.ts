"use client";

// Who is really online now. The routers say which vouchers are signed in and whose device has left the Wi-Fi;
// a router that has itself gone quiet can't say so any more, so its customers count as off until it is back.

import { useEffect, useMemo, useState } from "react";

import type { ActiveUser, RouterInfo } from "../data/dashboard-data";
import { isLoginDevice } from "../routers/deviceBrands";
import type { ControlInfo } from "../routers/routerConnection";

export function useOnlineCodes(routers: RouterInfo[], users: ActiveUser[]) {
  // null: not known (agents may not ask); the status saved on the router is used then.
  const [silent, setSilent] = useState<string | null>(null);
  const any = routers.length > 0;
  useEffect(() => {
    if (!any) return;
    let alive = true;
    let timer = 0;
    const load = async () => {
      try {
        const response = await fetch("/api/routers/control", { cache: "no-store", credentials: "same-origin" });
        if (response.status === 401 || response.status === 403) return window.clearInterval(timer);
        if (!response.ok) return;
        const json = (await response.json()) as { routers?: Record<string, ControlInfo> };
        // Kept as one text, so the screens only redraw when a router really went or came back.
        if (alive) setSilent(Object.entries(json.routers ?? {}).filter(([, c]) => c.hasToken && c.lostSignal).map(([ip]) => ip).sort().join("|"));
      } catch {
        /* keep what we know */
      }
    };
    const whenSeen = () => { if (!document.hidden) void load(); };
    timer = window.setInterval(whenSeen, 8000);
    document.addEventListener("visibilitychange", whenSeen);
    void load();
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", whenSeen); };
  }, [any]);

  return useMemo(() => {
    const lost = silent === null ? null : new Set(silent.split("|"));
    // Login devices (Cudy, TP-Link…) never check in: their sign-ins and sign-outs come by themselves.
    const quietRouters = new Set(routers.filter((r) => r.disconnected || ((lost ? lost.has(r.ip) : r.status === "Offline") && !isLoginDevice(r))).map((r) => r.ip));
    const onlineCodes = new Set<string>();
    const outOfRange = new Set<string>();
    for (const r of routers) {
      if (quietRouters.has(r.ip)) continue;
      const away = new Set(((r as { awayUsers?: string[] }).awayUsers ?? []).map((u) => u.toUpperCase()));
      for (const u of r.liveUsers ?? []) (away.has(u.toUpperCase()) ? outOfRange : onlineCodes).add(u.toUpperCase());
    }
    for (const u of users) if (u.voucherUsername && u.status !== "Offline" && !quietRouters.has(u.routerIp ?? "")) onlineCodes.add(u.voucherUsername.toUpperCase());
    for (const u of onlineCodes) outOfRange.delete(u); // back on another router
    return { quietRouters, onlineCodes, outOfRange };
  }, [silent, routers, users]);
}
