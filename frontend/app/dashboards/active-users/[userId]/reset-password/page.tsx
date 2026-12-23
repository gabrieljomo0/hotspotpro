"use client";

import { getUserId } from "@/components/dashboard/active-users/userLinks";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";

import { useUserRoutes } from "@/components/dashboard/active-users/userRoutes";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import {
  ActionPageLayout,
  NotFoundCard,
} from "@/components/dashboard/shared/ActionPageLayout";

export default function ResetPasswordPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = use(params);
  const decodedUserId = decodeURIComponent(userId);
  const router = useRouter();
  const routes = useUserRoutes();
  const { findUser, resetUserPassword, vouchers } = useDashboard();
  const [newPassword, setNewPassword] = useState<string | null>(null);

  const user = findUser(decodedUserId);

  if (!user) {
    return <NotFoundCard />;
  }

  const hasPassword = vouchers.some((v) => v.code.toLowerCase() === user.voucherUsername.toLowerCase() && !!v.password);
  if (!hasPassword) {
    return (
      <ActionPageLayout eyebrow="Reset voucher password" title={getUserId(user)} subtitle="This voucher has no password, only a code.">
        <button
          type="button"
          onClick={() => router.push(routes.listHref)}
          className="w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary hover:bg-primary-hover sm:w-auto"
        >
          Back
        </button>
      </ActionPageLayout>
    );
  }

  function handleConfirm() {
    const generated = resetUserPassword(decodedUserId);
    setNewPassword(generated);
  }

  if (newPassword) {
    return (
      <ActionPageLayout
        eyebrow="Reset voucher password"
        title={getUserId(user)}
      >
        <div className="rounded-2xl border border-emerald-200 bg-surface p-5">
          <div className="flex items-center gap-2 font-black text-emerald-800">
            <CheckCircle2 size={20} />
            Password reset successfully
          </div>
          <p className="mt-3 text-sm text-emerald-700">New password:</p>
          <p className="mt-1 font-mono text-lg font-bold text-emerald-900">
            {newPassword}
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push(routes.listHref)}
          className="mt-6 w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary hover:bg-primary-hover sm:w-auto"
        >
          Done
        </button>
      </ActionPageLayout>
    );
  }

  return (
    <ActionPageLayout
      eyebrow="Reset voucher password"
      title={getUserId(user)}
      subtitle={`This generates a new password for voucher username ${user.voucherUsername}. The current password will stop working immediately.`}
    >
      <button
        type="button"
        onClick={handleConfirm}
        className="w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary hover:bg-primary-hover sm:w-auto"
      >
        Yes, Reset Password
      </button>
    </ActionPageLayout>
  );
}
