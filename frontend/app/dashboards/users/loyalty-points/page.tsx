"use client";

import { Star } from "lucide-react";
import Link from "@/components/shared/AppLink";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { useLoyaltyStanding, type LoyaltyStanding } from "@/components/dashboard/shared/loyalty";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { usePortal } from "@/components/shared/portalView";
import { useCodeText } from "@/components/dashboard/vouchers/voucherRights";
import { getUserId, userActionHref } from "@/components/dashboard/active-users/userLinks";

export default function LoyaltyPointsPage() {
  const { users, loyaltySettings } = useDashboard();
  const portal = usePortal();
  const { userText } = useCodeText();
  const standing = useLoyaltyStanding();

  const rows = users
    .map((user) => ({ user, points: standing(getUserId(user)) }))
    .sort((a, b) => b.points.have - a.points.have);

  return (
    <section className="w-full">
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Loyalty Points
        <InfoTip label="About loyalty points">
          {loyaltySettings.enabled
            ? `Programme on: the free voucher is ${loyaltySettings.rewardPackageName}. Each customer is known by their phone.`
            : portal ? "The loyalty programme is off." : "The loyalty programme is off. Turn it on in Routers → Settings for all routers → Loyalty."}
        </InfoTip>
      </h1>

      <UsersNavTabs />

      <article className="overflow-hidden rounded-2xl border border-amber-200 bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-xs text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">User</th>
              <th className="px-5 py-3 font-semibold">Package</th>
              <th className="px-5 py-3 font-semibold">Earned</th>
              <th className="px-5 py-3 font-semibold">Progress</th>
              <th className="px-5 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ user, points }: { user: (typeof users)[number]; points: LoyaltyStanding }) => {
              const userId = getUserId(user);
              const pct = Math.min(
                100,
                Math.round(
                  points.goal > 0 ? (points.have / points.goal) * 100 : 0,
                ),
              );

              return (
                <tr key={userId} className="border-t border-line-soft">
                  <td className="px-5 py-3 font-semibold text-ink">
                    {userText(user, userId)}
                  </td>
                  <td className="px-5 py-3 text-ink-2">{user.package}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <Star size={13} />
                      {points.haveText}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="h-2 w-32 overflow-hidden rounded-full bg-amber-100">
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <Link
                      href={userActionHref(userId, portal ? undefined : "advanced-details")}
                      className="text-xs font-semibold text-ink hover:underline"
                    >
                      {portal ? "Details" : "View / Redeem"}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </article>
    </section>
  );
}
