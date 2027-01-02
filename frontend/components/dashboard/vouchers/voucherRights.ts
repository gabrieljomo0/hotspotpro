"use client";

// What may be done with vouchers on the pages the business and its agents share. The business: everything, as before.
// An agent: what the owner gave them. The business's own agent account has every permission.

import { maskCode } from "@/components/agent-portal/codeVisibility";
import { usePortal } from "@/components/shared/portalView";
import { policyForAgent } from "../agents/portalRules";
import { settingsOf } from "../agents/agentSettings";
import { useDashboard } from "../context/DashboardContext";

export function useVoucherRights() {
  const portal = usePortal();
  const { currentAgent, hotspotPolicySettings } = useDashboard();
  if (!portal) {
    const owner = currentAgent.isDefault;
    return { owner, give: owner, make: true, print: true, bulk: true, presets: true, block: owner, sell: owner, remove: true, send: true, edit: true, pause: true, blockUsers: true, prices: true };
  }
  const { agent, can } = portal;
  const all = agent.isDefault;
  return {
    /** Changes vouchers nobody has used yet: time, data, package, name of the batch. */
    owner: all,
    /** Giving vouchers to agents, or taking them back: the business only. */
    give: false,
    make: all || (settingsOf(agent).allowCreateVouchers && can("voucher.generate", "voucher.sell")),
    print: can("voucher.print"),
    /** Several vouchers at once. */
    bulk: can("voucher.bulk"),
    presets: can("voucher.presets"),
    block: can("voucher.cancel"),
    sell: can("voucher.sell"),
    remove: can("voucher.cancel"),
    send: all || (can("voucher.sell") && policyForAgent(agent, hotspotPolicySettings).smsVoucherSalesEnabled === true),
    edit: can("users.edit"),
    pause: can("users.terminateOwn", "users.terminateOther"),
    blockUsers: can("users.block"),
    prices: can("packages.viewPricing"),
  };
}

/** Codes as they show in lists: with "Agents can see voucher codes" off, an agent sees only the last two characters. */
export function useCodeText() {
  const portal = usePortal();
  const { hotspotPolicySettings } = useDashboard();
  const shown = !portal || portal.agent.isDefault || !hotspotPolicySettings || policyForAgent(portal.agent, hotspotPolicySettings).allowAgentsToViewVoucherCodes !== false;
  const codeText = (code: string) => (shown ? code : maskCode(code));
  return {
    shown,
    /** Data, times online and sites visited of one voucher. */
    usage: !portal || portal.can("users.view", "users.viewSessions"),
    codeText,
    /** A customer by the name lists use: their phone, or their voucher's code. */
    userText: (user: { voucherUsername: string }, id: string) => (id.toLowerCase() === user.voucherUsername.toLowerCase() ? codeText(id) : id),
  };
}
