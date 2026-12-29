// What a sold voucher was worth, written on the voucher when it is used, and a record of sales whose
// voucher is no longer in the list (deleted, cleaned up, pruned, marked expired). Money already made
// never changes because a price is edited later or a used voucher is thrown away.
//
// Plain logic on plain values: the store calls it for every save of the vouchers and packages lists.

type Row = Record<string, unknown>;

export const isFree = (v: Row) => v.saleType === "Giveaway" || v.saleType === "Free Trial";
/** Used, or used first and run out since. A voucher that expired without ever being used was never sold. */
export const wasUsed = (v: Row) => v.status === "Used" || (v.status === "Expired" && !!(v.usedAtMs || v.activatedAtMs));
export const isSale = (v: Row) => wasUsed(v) && !isFree(v);

const keyOf = (v: Row) => String(v?.code ?? "").toLowerCase();
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]).filter((r) => r && typeof r === "object") : []);
export const moneyOf = (value: unknown) => {
  const n = parseFloat(String(value ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** Today's price per package name: the live ones, then deleted ones that can still be restored. */
export function priceMap(packages: unknown, deletedPackages: unknown): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of rows(deletedPackages)) {
    const p = d.pkg as Row | undefined;
    if (p?.name) out.set(String(p.name), moneyOf(p.price));
  }
  for (const p of rows(packages)) if (p.name) out.set(String(p.name), moneyOf(p.price));
  return out;
}

/** What a sale counts for: the price kept on it, else today's package price (sales from before prices were kept). */
export function saleValue(v: Row, prices: Map<string, number>): number {
  if (isFree(v)) return 0;
  return typeof v.soldPrice === "number" ? v.soldPrice : prices.get(String(v.packageName ?? "")) ?? 0;
}

/** Live vouchers plus the sales whose voucher is gone (a restored voucher is counted once). */
export function withPastSales<T extends Row>(vouchers: T[], history: unknown): T[] {
  const have = new Set(vouchers.map(keyOf));
  return [...vouchers, ...(rows(history) as T[]).filter((h) => !have.has(keyOf(h)))];
}

/**
 * Vouchers about to be saved: each sold one gets the price it was sold at, once. The price is never taken
 * from a browser (`trusted` = the server's own save, e.g. an online purchase with the amount that was paid).
 */
export function stampSales(next: unknown, previous: unknown, history: unknown, prices: Map<string, number>, batches: unknown, trusted: boolean): unknown {
  if (!Array.isArray(next)) return next;
  const before = new Map(rows(previous).map((v) => [keyOf(v), v]));
  const gone = new Map(rows(history).map((v) => [keyOf(v), v]));
  const batchPrice = new Map(rows(batches).map((b) => [String(b.id), b.price]));
  let changed = false;
  const out = (next as Row[]).map((v) => {
    if (!v || typeof v !== "object") return v;
    // Marked as sold by mistake and put back: the next sale gets its own price.
    const kept = trusted && v.status === "Available" ? undefined : before.get(keyOf(v))?.soldPrice ?? gone.get(keyOf(v))?.soldPrice;
    let price: number | undefined;
    if (typeof kept === "number") price = kept;
    else if (trusted && typeof v.soldPrice === "number") price = v.soldPrice;
    else if (isSale(v)) {
      const now = prices.get(String(v.packageName ?? ""));
      price = now ?? (v.batchId && batchPrice.has(String(v.batchId)) ? moneyOf(batchPrice.get(String(v.batchId))) : undefined);
    }
    if (v.soldPrice === price) return v;
    changed = true;
    if (price !== undefined) return { ...v, soldPrice: price };
    const { soldPrice: _drop, ...rest } = v;
    void _drop;
    return rest;
  });
  return changed ? out : next;
}

// An hour less: the browser that empties the Trash may have a clock that is a little ahead.
const WEEK = 7 * 86400000 - 3600000;
const codesIn = (trash: unknown) => new Set(rows(trash).flatMap((e) => rows(e.vouchers).map(keyOf)));
/** Entries the system or a status change put in the Trash, not a "delete" by the owner. */
const automatic = (entry: Row) => entry.kind === "expired" || /-(prune|unused)/.test(String(entry.id ?? ""));

/**
 * The Trash was saved: past sales whose voucher the owner deleted for good (by hand, or a week after deleting it)
 * are marked, so the list of vouchers bought leaves them out. Their money stays. What a clean-up removed is not
 * marked when its week is over. Null when nothing changes.
 */
export function purgedSales(next: unknown, previous: unknown, history: unknown, vouchers: unknown, now = Date.now()): Row[] | null {
  const left = new Set(rows(next).map((e) => String(e.id)));
  const gone = rows(previous).filter((e) => !left.has(String(e.id)) && !(automatic(e) && now - Number(e.trashedAtMs) >= WEEK));
  if (!gone.length) return null;
  const codes = codesIn(gone), still = codesIn(next), live = new Set(rows(vouchers).map(keyOf));
  let changed = false;
  const out = rows(history).map((h) => {
    const key = keyOf(h);
    if (h.purgedAtMs || !codes.has(key) || still.has(key) || live.has(key)) return h;
    changed = true;
    return { ...h, purgedAtMs: now };
  });
  return changed ? out : null;
}

const DETAILS = ["expiresAtMs", "bytesUsed", "lastSeenMs", "extraSeconds", "extraBytes", "limitBy", "countFrom", "addedTo", "soldByHandMs", "changes"];

/**
 * The record of sales whose voucher left the list; null when nothing changes. `trash` is given when a person saved
 * the list: a voucher that is not in the Trash either was deleted for good (with its package).
 */
export function pastSales(next: unknown, previous: unknown, history: unknown, batches: unknown, now = Date.now(), trash?: unknown): Row[] | null {
  const trashed = trash === undefined ? null : codesIn(trash);
  const live = new Set(rows(next).map(keyOf));
  const old = rows(history);
  const kept = old.filter((h) => !live.has(keyOf(h)));
  const have = new Set(kept.map(keyOf));
  const batchOf = new Map(rows(batches).map((b) => [String(b.id), b]));
  const added: Row[] = [];
  for (const v of rows(previous)) {
    const key = keyOf(v);
    if (!key || live.has(key) || have.has(key) || !isSale(v)) continue;
    have.add(key);
    const batch = v.batchId ? batchOf.get(String(v.batchId)) : undefined;
    added.push({
      code: v.code, password: null, packageName: v.packageName, status: "Used", saleType: v.saleType, delivery: v.delivery,
      usedByCustomerId: null, redeemerPhone: v.redeemerPhone ?? null, agentId: v.agentId, ...(v.agentSide ? { agentSide: true } : {}), batchId: v.batchId ?? null,
      generatedAt: v.generatedAt, generatedAtMs: v.generatedAtMs, usedAtMs: v.usedAtMs ?? v.activatedAtMs ?? v.generatedAtMs,
      ...(v.activatedAtMs ? { activatedAtMs: v.activatedAtMs } : {}),
      ...(typeof v.soldPrice === "number" ? { soldPrice: v.soldPrice } : {}),
      ...(v.firstRouterIp ? { firstRouterIp: v.firstRouterIp } : {}),
      // Its batch may be deleted too: keep what the reports need from it.
      ...(batch ? { soldBatch: { id: batch.id, routerIps: batch.routerIps ?? [], assignedAgentIds: batch.assignedAgentIds ?? [], reference: batch.reference ?? "", walletCharged: batch.walletCharged ?? 0 } } : {}),
      // Under its own name, so nothing takes this record for a voucher that still works.
      last: Object.fromEntries(DETAILS.filter((k) => v[k] !== undefined).map((k) => [k, v[k]])),
      removedAtMs: now,
      ...(trashed && !trashed.has(key) ? { purgedAtMs: now } : {}),
    });
  }
  return added.length || kept.length !== old.length ? [...added, ...kept] : null;
}
