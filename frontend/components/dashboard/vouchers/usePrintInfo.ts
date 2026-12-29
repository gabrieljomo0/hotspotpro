"use client";

// What a printed voucher says besides its code: the name of the router it is for (or of its site, or the business) and the address that opens the login page there.

import { useEffect, useState } from "react";
import { useDashboard } from "../context/DashboardContext";
import type { VoucherName } from "../shared/types";

type Info = { business: string; use?: VoucherName; watermark?: boolean; routers: Record<string, { name: string; router?: string; site?: string; address: string }> };
export type PrintInfo = { /** The name the owner chose. */ use: VoucherName; sites: boolean; markOf: (code: string, use: VoucherName) => PrintMark };
export type PrintMark = { businessName: string; address: string; watermark: boolean };

/** Undefined while it is being asked for. When it cannot be reached the vouchers still print, with the account's name. */
export function usePrintInfo(): PrintInfo | undefined {
  const { branding, vouchers, voucherBatches } = useDashboard();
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
  const markOf: PrintInfo["markOf"] = (code, use) => {
    const listed = (ipsOf.get(code) ?? []).filter((ip) => info?.routers[ip]);
    const rows = (listed.length ? listed : all).map((ip) => info!.routers[ip]);
    // Good on routers with different names: the site they share, else the business name, fits all of them.
    const site = only(rows.map((r) => r.site ?? "")), business = only(rows.map((r) => r.name)) || info?.business || branding.businessName;
    return {
      businessName: use === "none" ? "" : (use === "router" && only(rows.map((r) => r.router ?? ""))) || (use !== "business" && site) || business,
      address: only(rows.map((r) => r.address)),
      watermark: info?.watermark ?? false,
    };
  };
  return { use: info?.use ?? "router", sites: Object.values(info?.routers ?? {}).some((r) => r.site), markOf };
}
