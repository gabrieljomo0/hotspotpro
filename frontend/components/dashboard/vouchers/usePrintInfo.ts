"use client";

// What a printed voucher says besides its code: the name of the router it is for (or of its site, or the business) and the address that opens the login page there.

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useDashboard } from "../context/DashboardContext";
import type { VoucherName } from "../shared/types";

type Info = { business: string; /** What the QR code on a voucher opens, before the # and the code. */ scan?: string; own?: string; use?: VoucherName; watermark?: boolean; routers: Record<string, { name: string; pin?: boolean | null; router?: string; site?: string; address: string }> };
export type PrintInfo = { /** The name the owner chose. */ use: VoucherName; /** The custom name set before, if any. */ own: string; /** Tells this business from another one in the same browser. */ id: string; sites: boolean; markOf: (code: string, use: VoucherName, own?: string) => PrintMark; /** The password to print: none where the login page asks for one code only. */ passwordOf: (code: string, password: string | null) => string | null };
export type PrintMark = { businessName: string; address: string; watermark: boolean; scan: string; /** Printed in an agent's portal: that agent, small under the name. */ agentName: string };

/** Undefined while it is being asked for. When it cannot be reached the vouchers still print, with the account's name. */
export function usePrintInfo(): PrintInfo | undefined {
  const { branding, vouchers, voucherBatches, agents } = useDashboard();
  const path = usePathname();
  // Only what an agent prints carries a name; the owner's own profile there is the business itself.
  const portalOf = /^\/agent-portal\/([^/]+)/.exec(path ?? "")?.[1];
  const agent = portalOf ? agents.find((a) => a.id === decodeURIComponent(portalOf)) : undefined;
  const agentName = agent && !agent.isDefault ? agent.name.trim() : "";
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void fetch("/api/vouchers/print-info", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? (r.json() as Promise<Info>) : null))
      .catch(() => null)
      .then((body) => { if (alive) setInfo(body); });
    return () => { alive = false; };
  }, []);
  if (info === undefined) return undefined;

  const all = Object.keys(info?.routers ?? {});
  const batchOf = new Map(voucherBatches.map((b) => [b.id, b]));
  const ipsOf = new Map(vouchers.map((v) => [v.code, (v.batchId && batchOf.get(v.batchId)?.routerIps) || []]));
  const only = (list: string[]) => { const set = [...new Set(list)]; return set.length === 1 ? set[0] : ""; };
  const markOf: PrintInfo["markOf"] = (code, use, own = info?.own ?? "") => {
    const listed = (ipsOf.get(code) ?? []).filter((ip) => info?.routers[ip]);
    const rows = (listed.length ? listed : all).map((ip) => info!.routers[ip]);
    // Good on routers with different names: the site they share, else the business name, fits all of them.
    const site = only(rows.map((r) => r.site ?? "")), business = only(rows.map((r) => r.name)) || info?.business || branding.businessName;
    return {
      businessName: use === "none" ? "" : (use === "own" && own.trim()) || ((use === "router" || use === "own") && only(rows.map((r) => r.router ?? ""))) || (use !== "business" && site) || business,
      address: only(rows.map((r) => r.address)),
      watermark: info?.watermark ?? false,
      scan: info?.scan ?? "",
      agentName,
    };
  };
  const passwordOf: PrintInfo["passwordOf"] = (code, password) => {
    const listed = (ipsOf.get(code) ?? []).filter((ip) => info?.routers[ip]);
    // Its router is gone: as the login pages of the other routers ask, when they all ask the same.
    const asks = new Set(listed.length ? listed.map((ip) => info!.routers[ip].pin === true) : all.map((ip) => info!.routers[ip].pin).filter((pin) => typeof pin === "boolean"));
    if (asks.size !== 1) return password;
    // Made without a password: on a page that asks for one, the code is typed in both places.
    return asks.has(true) ? null : password || code;
  };
  return { passwordOf, own: info?.own ?? "", id: info?.scan?.split("/v/")[1] ?? "", use: info?.use ?? "router", sites: Object.values(info?.routers ?? {}).some((r) => r.site), markOf };
}
