// Who pushed a voucher to an agent: the admin who made the batch, else the site it was made for, else the router.

import type { Voucher, VoucherBatch } from "@/components/dashboard/shared/types";

type Named = { id: string; name: string };
type RouterLite = { ip: string; name: string; siteId?: string | null };

export type Origin = { by: string; site: string | null; router: string | null };

export function batchOrigin(
  batch: VoucherBatch | undefined,
  agents: Array<Named & { isDefault?: boolean }>,
  routers: RouterLite[],
  sites: Named[],
  adminName?: string,
): Origin {
  const ips = batch?.routerIps ?? [];
  const rs = ips.map((ip) => routers.find((r) => r.ip === ip)).filter((r): r is RouterLite => !!r);
  const siteIds = [...new Set(rs.map((r) => r.siteId).filter(Boolean))] as string[];
  const site = siteIds.length === 1 ? (sites.find((s) => s.id === siteIds[0])?.name ?? null) : siteIds.length > 1 ? `${siteIds.length} sites` : null;
  const router = rs.length === 1 ? rs[0].name : rs.length > 1 ? `${rs.length} routers` : null;
  const creator = batch ? agents.find((a) => a.id === batch.agentId) : undefined;
  const admin = creator ? (creator.isDefault ? adminName || creator.name : creator.name) : adminName || null;
  return { by: admin || site || router || "the admin", site, router };
}

/** "Pushed by Ama", "Created by Kofi", "Bought by Kofi". */
export function originText(source: "sent" | "made" | "bought", agentName: string, origin?: Origin) {
  if (source === "sent") return `Pushed by ${origin?.by ?? "the admin"}`;
  return source === "made" ? `Created by ${agentName}` : `Bought by ${agentName}`;
}

/** The other places a pushed voucher came from, e.g. "Site East · Router 2". */
export function originPlaces(origin?: Origin) {
  if (!origin) return "";
  return [origin.site, origin.router].filter((x) => x && x !== origin.by).join(" · ");
}

export function batchOf(v: Voucher, batchById: Map<string, VoucherBatch>) {
  return v.batchId ? batchById.get(v.batchId) : undefined;
}
