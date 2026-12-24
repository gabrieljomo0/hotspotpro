// How far a customer is with the loyalty programme, by the way of earning the owner chose (same rules as the server's loyalty.ts).
import { useDashboard } from "../context/DashboardContext";
import { parsePrice } from "../revenue/sales";
import { money } from "./currency";
import { isReleased } from "./features";
import type { LoyaltySettings } from "./types";
import { useMe } from "./useMe";

export type LoyaltyStanding = { enabled: boolean; have: number; goal: number; reward: string; canRedeem: boolean; haveText: string; goalText: string };

export function useLoyaltyStanding(): (userId: string) => LoyaltyStanding {
  const { findUser, routers, packages, getLoyaltyRow, loyaltySettings, loyaltyStrategy, getLoyaltySettingsForBusiness } = useDashboard();
  // Counting vouchers or a percentage works from the moment the feature is released to this business.
  const rewards = isReleased(useMe(), "rewards");
  return (userId) => {
    const user = findUser(userId);
    const site = loyaltyStrategy === "per-business" ? routers.find((r) => r.ip === user?.routerIp)?.siteId : undefined;
    const s: LoyaltySettings = site ? getLoyaltySettingsForBusiness(site) : loyaltySettings;
    const by = rewards ? s.earnBy ?? "hours" : "hours";
    const row = getLoyaltyRow(userId);
    const reward = packages.find((p) => p.name === s.rewardPackageName);
    const have = by === "vouchers" ? row?.vouchers ?? 0 : by === "percent" ? row?.credit ?? 0 : Math.floor(row?.points ?? 0);
    const goal = by === "vouchers" ? s.vouchersNeeded ?? 10 : by === "percent" ? parsePrice(String(reward?.price ?? "")) : s.pointsToVoucherThreshold;
    const text = (n: number) => (by === "vouchers" ? `${n} ${n === 1 ? "voucher" : "vouchers"}` : by === "percent" ? money(n) : `${n} points`);
    return { enabled: s.enabled, have, goal, reward: s.rewardPackageName, canRedeem: s.enabled && !!reward && goal > 0 && have >= goal, haveText: text(have), goalText: text(goal) };
  };
}
