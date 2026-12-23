// One router's report, from the first record to today: every sale made on it (online payments on its
// captive portal and vouchers first used on it), customer logins and what happened to the router.
// Data used per day/month comes from routerUsage (the page already loads it).

import { allPayments, allSessions, getState, usageSnapshot, nasKeyOf, type RadiusSession } from "./store";
import { region } from "./region";
import { priceMap, saleValue, withPastSales } from "./saleRecords";
import { businessPhone, list, type Vch } from "./packages";
import { routerForNas, routerRows, routerSessionList } from "./routerUsage";

export type ReportSale = {
  at: string;
  amount: number;
  currency: string;
  packageName: string;
  /** "online": paid by Mobile Money on this router's portal. "voucher": a voucher first used on this router. */
  how: "online" | "voucher";
  code: string;
  /** Agent name, or the buyer's phone with the middle hidden. */
  by: string;
  /** The agent whose stock it came from ("" for online payments). */
  agentId: string;
  free: boolean;
};

export type ReportEvent = { at: string; kind: "sale" | "login" | "router"; text: string };

export type RouterReport = {
  routerName: string;
  currency: string;
  sales: ReportSale[];
  events: ReportEvent[];
  /** Oldest thing the report knows about (sale, login, router event). */
  since: string | null;
};

const FREE = new Set(["Free Trial", "Giveaway"]);
const maskPhone = (p: string) => (p.length > 6 ? `${p.slice(0, 3)}••••${p.slice(-3)}` : p);

function duration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  const h = Math.floor(s / 3600);
  return h < 48 ? `${h}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(h / 24)} days`;
}
function bytes(n: number) {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function routerReport(routerIp: string): RouterReport {
  const routers = routerRows();
  const row = (getState("routers")?.value as Array<Record<string, unknown>> | undefined)?.find((r) => r?.ip === routerIp);
  const currency = region().currency;

  // Online payments made on this router's portal.
  const paid = allPayments().filter((p) => p.status === "paid" && p.paidAt);
  const paidCodes = new Set(paid.map((p) => (p.voucherCode ?? "").toLowerCase()).filter(Boolean));
  const sales: ReportSale[] = paid
    .filter((p) => p.routerIp === routerIp)
    .map((p) => ({
      at: p.paidAt as string,
      amount: p.amount,
      currency: p.currency || currency,
      packageName: p.packageName,
      how: "online" as const,
      code: p.voucherCode ?? "",
      by: maskPhone(p.phone),
      agentId: "",
      free: false,
    }));

  // Vouchers (agents, counter, printed) counted on the router where they were first used. Older vouchers
  // have no record of that, so their earliest session the server still keeps decides.
  const { nas, nasLinks } = usageSnapshot();
  const ownerOfKey = new Map<string, string | null>();
  for (const [key, info] of Object.entries(nas)) ownerOfKey.set(key, routerForNas(key, info, nasLinks, routers));
  const firstSession = new Map<string, RadiusSession>();
  for (const s of allSessions()) {
    if (s.simulated) continue;
    const name = s.username.toLowerCase();
    const seen = firstSession.get(name);
    if (!seen || s.startedAt < seen.startedAt) firstSession.set(name, s);
  }
  const agents = new Map(list<{ id: string; name?: string }>("agents").map((a) => [a.id, a.name ?? ""]));
  const prices = priceMap(getState("packages")?.value, getState("deletedPackages")?.value);
  for (const v of withPastSales(list<Vch>("vouchers"), getState("salesHistory")?.value)) {
    if (!v.activatedAtMs && v.status === "Available") continue; // never used: not sold on any router yet
    if (paidCodes.has(v.code.toLowerCase())) continue; // already counted as an online payment
    let on = v.firstRouterIp ?? null;
    if (!on) {
      const s = firstSession.get(v.code.toLowerCase());
      on = s ? ownerOfKey.get(nasKeyOf(s.routerIp, s.nasIdentifier)) ?? null : null;
    }
    if (on !== routerIp) continue;
    const free = FREE.has(v.saleType);
    sales.push({
      at: new Date(v.usedAtMs ?? v.activatedAtMs ?? v.generatedAtMs).toISOString(),
      amount: free ? 0 : saleValue(v, prices),
      currency,
      packageName: v.packageName,
      how: "voucher",
      code: v.code,
      by: agents.get(v.agentId) || (businessPhone(v) ? maskPhone(businessPhone(v)!) : ""),
      agentId: v.agentId || "",
      free,
    });
  }
  sales.sort((a, b) => (a.at < b.at ? 1 : -1));

  // Timeline: sales, customer logins on this router and what happened to the router itself.
  const events: ReportEvent[] = sales.map((s) => ({
    at: s.at,
    kind: "sale" as const,
    text: s.free
      ? `${s.packageName} given free (${s.code})`
      : `${s.packageName} sold${s.how === "online" ? " online" : ""}: ${s.currency} ${s.amount.toFixed(2)}${s.by ? ` · ${s.by}` : ""}`,
  }));
  for (const s of routerSessionList(routerIp)) {
    if (s.simulated) continue;
    const used = s.bytesIn + s.bytesOut;
    events.push({
      at: s.startedAt,
      kind: "login",
      text: `${s.username} logged in${s.stoppedAt ? ` · online ${duration(s.seconds)}` : " · still online"} · ${bytes(used)} used`,
    });
  }
  const activity = Array.isArray(row?.activity) ? (row?.activity as Array<{ at?: unknown; text?: unknown }>) : [];
  for (const a of activity) {
    if (typeof a?.at === "string" && typeof a?.text === "string") events.push({ at: a.at, kind: "router", text: a.text });
  }
  for (const [key, text] of [["provisionedAt", "Setup finished"], ["createdAt", "Router added"], ["lastCheckIn", "Last check-in from the router"]] as const) {
    const at = row?.[key];
    if (typeof at === "string" && !Number.isNaN(Date.parse(at))) events.push({ at, kind: "router", text });
  }
  events.sort((a, b) => (a.at < b.at ? 1 : -1));

  return {
    routerName: typeof row?.name === "string" ? row.name : routerIp,
    currency,
    sales: sales.slice(0, 20000),
    events: events.slice(0, 3000),
    since: events.length ? events[events.length - 1].at : null,
  };
}
