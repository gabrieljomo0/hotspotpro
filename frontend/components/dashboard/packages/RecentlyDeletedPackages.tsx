"use client";

// Under the packages table: a short link to the Trash when something is in it.

import Link from "@/components/shared/AppLink";
import { Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";

export function RecentlyDeletedPackages() {
  const { deletedPackages } = useDashboard();
  if (deletedPackages.length === 0) return null;
  const n = deletedPackages.length;
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-3 text-sm">
      <Trash2 size={16} className="text-ink-2" />
      <span className="font-bold text-ink">Trash</span>
      <span className="text-muted">
        {n} deleted package{n === 1 ? "" : "s"}
      </span>
      <InfoTip label="About the Trash">
        Deleted packages wait in the Trash with {n === 1 ? "its" : "their"} vouchers for 7 days. Restore one from there before then, or it is gone for good.
      </InfoTip>
      <Link href="/dashboards/trash" className="ml-auto font-semibold text-ink hover:underline">
        Open →
      </Link>
    </div>
  );
}
