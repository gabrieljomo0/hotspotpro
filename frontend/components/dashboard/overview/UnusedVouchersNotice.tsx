"use client";

// "500 vouchers were not used for 3 months and will be deleted on ...". Keep them, or delete them now.

import { useState } from "react";
import { Clock } from "lucide-react";
import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { refreshNow } from "../context/syncClient";
import { useServerValue } from "../context/usePersistedState";
import { askConfirm } from "../shared/askConfirm";
import { InfoTip } from "../shared/InfoTip";

type Notice = { count: number; deleteAtMs?: number };
const NONE: Notice = { count: 0 };

export function UnusedVouchersNotice() {
  const portal = usePortal();
  const { currentAgent, showToast } = useDashboard();
  const notice = useServerValue<Notice>("unusedVouchers", NONE);
  const [answered, setAnswered] = useState<number | null>(null);
  if (portal || !currentAgent.isDefault || !notice.count || !notice.deleteAtMs || answered === notice.deleteAtMs) return null;
  const many = `${notice.count.toLocaleString("en-US")} voucher${notice.count === 1 ? "" : "s"}`;
  const day = new Date(notice.deleteAtMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  function answer(action: "keep" | "delete") {
    setAnswered(notice.deleteAtMs!);
    void fetch("/api/vouchers/unused", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) })
      .then(async (response) => {
        if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { message?: string }).message);
        showToast(action === "keep" ? `${many} kept.` : `${many} deleted. You can put them back from the Trash for 7 days.`);
        void refreshNow();
      })
      .catch((error: Error) => {
        setAnswered(null);
        showToast(error.message || "That did not work. Try again.");
      });
  }

  return (
    <div data-testid="unused-notice" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="flex items-center gap-2 text-sm text-ink">
        <Clock size={18} className="shrink-0 text-amber-600" />
        <span><b>{many}</b> not used for 3 months. Will be deleted on <b>{day}</b>.</span>
        <InfoTip>Press Keep if you still want to use them: they stay, and we ask again after another 3 months. If you do nothing they are deleted on that day, and stay in the Trash for 7 days.</InfoTip>
      </p>
      <div className="flex items-center gap-2">
        <button type="button" data-testid="unused-keep" onClick={() => answer("keep")} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">Keep them</button>
        <button
          type="button"
          data-testid="unused-delete-now"
          onClick={() => void askConfirm(`Delete ${many} that were not used for 3 months? They stay in the Trash for 7 days.`, "Delete them").then((ok) => { if (ok) answer("delete"); })}
          className="rounded-xl border border-line-strong px-4 py-2 text-xs font-bold text-red-600 hover:bg-soft"
        >
          Delete now
        </button>
      </div>
    </div>
  );
}
