"use client";

// What a printed voucher says besides its code: the business name of the router it is for (one name for all
// routers when they share it), the address that opens the login page there, and the small HotspotPro line.

import { useEffect, useState } from "react";
import { useDashboard } from "../context/DashboardContext";

type Info = { business: string; brand: boolean; watermark?: boolean; routers: Record<string, { name: string; address: string }> };
export type PrintMark = { businessName: string; address: string; brand: boolean; watermark: boolean };

/** Undefined while it is being asked for. When it cannot be reached the vouchers still print, with the account's name. */
export function usePrintInfo(): ((code: string) => PrintMark) | undefined {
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
  return (code) => {
    const listed = (ipsOf.get(code) ?? []).filter((ip) => info?.routers[ip]);
    const rows = (listed.length ? listed : all).map((ip) => info!.routers[ip]);
    return {
      // Routers with different names: the account's own name fits all of them.
      businessName: branding.showNameOnVouchers === false ? "" : only(rows.map((r) => r.name)) || info?.business || branding.businessName,
      address: only(rows.map((r) => r.address)),
      brand: info?.brand ?? false,
      watermark: info?.watermark ?? false,
    };
  };
}
