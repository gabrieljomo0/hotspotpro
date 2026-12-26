"use client";

import { LengthFields, NO_LENGTH, lengthText, minutesOf, type Length } from "@/components/dashboard/shared/LengthFields";
import { getUserId } from "@/components/dashboard/active-users/userLinks";
import { use, useState } from "react";
import { useRouter } from "next/navigation";

import { useUserRoutes } from "@/components/dashboard/active-users/userRoutes";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import {
  ActionPageLayout,
  NotFoundCard,
} from "@/components/dashboard/shared/ActionPageLayout";

const QUICK_OPTIONS = ["1 hour", "3 hours", "6 hours", "12 hours", "1 day", "7 days"];

export default function ExtendAccessPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = use(params);
  const decodedUserId = decodeURIComponent(userId);
  const router = useRouter();
  const routes = useUserRoutes();
  const { findUser, extendUserAccess } = useDashboard();

  const [length, setLength] = useState<Length>(NO_LENGTH);
  const minutes = minutesOf(length);

  const user = findUser(decodedUserId);

  if (!user) {
    return <NotFoundCard />;
  }

  function applyExtension(label: string) {
    extendUserAccess(decodedUserId, label);
    router.push(routes.listHref);
  }

  function handleCustomSubmit() {
    if (minutes !== null) applyExtension(lengthText(minutes));
  }

  return (
    <ActionPageLayout
      eyebrow="Extend voucher"
      title={getUserId(user)}
      subtitle={`Current time left: ${user.timeLeft}`}
    >
      <p className="mb-3 text-sm font-semibold text-ink-2">Quick options</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {QUICK_OPTIONS.map((option) => (
          <button
            type="button"
            key={option}
            onClick={() => applyExtension(option)}
            className="rounded-xl border border-line px-3 py-2.5 text-sm font-semibold text-ink-2 transition hover:border-focus hover:bg-soft hover:text-ink"
          >
            +{option}
          </button>
        ))}
      </div>

      <p className="mb-3 mt-6 text-sm font-semibold text-ink-2">
        Or type days, hours and minutes
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full max-w-sm"><LengthFields value={length} onChange={setLength} /></div>
        <button
          type="button"
          onClick={handleCustomSubmit}
          disabled={minutes === null}
          className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-line disabled:text-faint"
        >
          Extend
        </button>
      </div>
    </ActionPageLayout>
  );
}
