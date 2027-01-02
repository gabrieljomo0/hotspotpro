"use client";


import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { useCodeText, useVoucherRights } from "@/components/dashboard/vouchers/voucherRights";
import { getUserId, userActionHref } from "@/components/dashboard/active-users/userLinks";
import Link from "@/components/shared/AppLink";

export default function BlockedDevicesPage() {
  const { users, getConnectionState } = useDashboard();

  const rights = useVoucherRights();
  const { codeText, userText } = useCodeText();
  const blockedUsers = users.filter(
    (user) => getConnectionState(getUserId(user)).blocked,
  );

  return (
    <section className="w-full">
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Blocked Devices
        <InfoTip label="About blocked devices">
          Devices you blocked from your network ({blockedUsers.length} now). They can&apos;t get online until you unblock them.
          Press Manage to unblock.
        </InfoTip>
      </h1>

      <UsersNavTabs />

      <article className="overflow-hidden rounded-2xl border border-red-200 bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        {blockedUsers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-faint">
            No devices are currently blocked.
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Phone / Username</th>
                <th className="px-5 py-3 font-semibold">Package</th>
                <th className="px-5 py-3 font-semibold">Voucher Username</th>
                <th className="px-5 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {blockedUsers.map((user) => {
                const userId = getUserId(user);
                return (
                  <tr key={userId} className="border-t border-line-soft">
                    <td className="px-5 py-3 font-semibold text-ink">
                      {userText(user, userId)}
                    </td>
                    <td className="px-5 py-3 text-ink-2">
                      {user.package}
                    </td>
                    <td className="px-5 py-3 font-mono text-ink-2">
                      {codeText(user.voucherUsername)}
                    </td>
                    <td className="px-5 py-3">
                      {rights.blockUsers && <Link
                        href={userActionHref(userId, "block")}
                        className="text-xs font-semibold text-ink hover:underline"
                      >
                        Manage
                      </Link>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
