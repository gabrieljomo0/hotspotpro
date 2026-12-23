"use client";

import { getUserId } from "@/components/dashboard/active-users/userLinks";
import { use } from "react";
import { useRouter } from "next/navigation";

import { useUserRoutes } from "@/components/dashboard/active-users/userRoutes";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import {
  ActionPageLayout,
  NotFoundCard,
} from "@/components/dashboard/shared/ActionPageLayout";

export default function PauseUserPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = use(params);
  const decodedUserId = decodeURIComponent(userId);
  const router = useRouter();
  const routes = useUserRoutes();
  const { findUser, getConnectionState, togglePauseUser } = useDashboard();

  const user = findUser(decodedUserId);

  if (!user) {
    return <NotFoundCard />;
  }

  const state = getConnectionState(decodedUserId);

  function handleConfirm() {
    togglePauseUser(decodedUserId);
    router.push(routes.listHref);
  }

  return (
    <ActionPageLayout
      eyebrow="Connection control"
      title={state.paused ? "Resume this connection?" : "Pause this connection?"}
      subtitle={`${getUserId(user)} · currently ${
        state.paused ? "paused" : "active"
      }`}
    >
      <p className="text-sm leading-6 text-muted">
        {state.paused
          ? "They can sign in and go online again. Their time kept running while paused."
          : "They are signed out and can't sign in until you resume them. Their time keeps running."}
      </p>

      <button
        type="button"
        onClick={handleConfirm}
        className={`mt-6 w-full rounded-xl px-5 py-3 text-sm font-semibold text-white sm:w-auto ${
          state.paused
            ? "bg-emerald-600 hover:bg-emerald-700"
            : "bg-amber-600 hover:bg-amber-700"
        }`}
      >
        {state.paused ? "Yes, Resume Connection" : "Yes, Pause Connection"}
      </button>
    </ActionPageLayout>
  );
}
