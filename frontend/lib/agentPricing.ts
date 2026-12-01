// What a reselling agent pays per voucher, from Main hotspot settings → Agents → Pricing model.
//
//  - Per package: the package's own "Agent price" when set, otherwise the normal price.
//  - Percentage discount: the normal price less the discount (e.g. 10% off GHS 5 = GHS 4.50).
//  - Fixed markup: the normal price less a fixed amount, which is the agent's profit per voucher.
//
// The price never goes below zero, and never above the normal price.

export type AgentPricingPolicy = {
  agentResellingEnabled?: boolean;
  agentPricingModel?: string;
  agentDiscountPercent?: number;
  agentFixedMarkup?: number;
};

export function moneyOf(value: string | number | null | undefined): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const n = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function agentPriceFor(pkg: { price: string; agentPrice?: string } | undefined, policy: AgentPricingPolicy): number {
  if (!pkg) return 0;
  const retail = moneyOf(pkg.price);
  if (retail <= 0) return 0;
  const model = policy.agentPricingModel ?? "";
  let price = retail;
  if (model.startsWith("Percentage")) {
    const pct = Math.max(0, Math.min(100, Number(policy.agentDiscountPercent ?? 10) || 0));
    price = retail * (1 - pct / 100);
  } else if (model.startsWith("Fixed")) {
    price = retail - Math.max(0, Number(policy.agentFixedMarkup ?? 1) || 0);
  } else {
    const own = moneyOf(pkg.agentPrice);
    if (own > 0) price = own;
  }
  return Math.round(Math.max(0, Math.min(retail, price)) * 100) / 100;
}
