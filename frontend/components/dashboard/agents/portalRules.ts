import type { AgentProfile, HotspotPolicySettings } from "../shared/types";

// Portal & reselling rules for one agent: their own when "ownPortalRules" is on (Agent page ->
// Settings), otherwise the business-wide ones (Settings -> Hotspot -> Agents). Use policyForAgent()
// wherever the agent portal or an agent's prices read these rules.

export function policyForAgent(agent: Pick<AgentProfile, "settings"> | null | undefined, policy: HotspotPolicySettings): HotspotPolicySettings {
  const own = agent?.settings;
  if (!own?.ownPortalRules) return policy;
  return {
    ...policy,
    allowAgentsToViewVoucherCodes: own.seeVoucherCodes !== false,
    agentResellingEnabled: own.resellingEnabled !== false,
    agentPricingModel: (own.pricingModel || policy.agentPricingModel) as HotspotPolicySettings["agentPricingModel"],
    agentDiscountPercent: Number.isFinite(own.discountPercent) ? own.discountPercent : policy.agentDiscountPercent,
    agentFixedMarkup: Number.isFinite(own.fixedMarkup) ? own.fixedMarkup : policy.agentFixedMarkup,
    voucherMinQuantity: Math.max(1, Number(own.minQty) || 1),
    voucherMaxQuantity: Math.max(1, Number(own.maxQty) || policy.voucherMaxQuantity),
    smsVoucherSalesEnabled: own.smsSales === true,
  };
}
