"use client";

// Under the packages table: a short link to the Trash when something is in it.

import Link from "next/link";
import { Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";

export function RecentlyDeletedPackages() {
  const { deletedPackages } = useDashboard();
  if (deletedPackages.length === 0) return null;
  const n = deletedPackages.length;
  return (
    <Link
      href="/dashboards/trash"
      className="mt-6 flex items-center gap-3 rounded-2xl border border-[#e6e6e6] bg-white px-5 py-4 text-sm shadow-[0_8px_24px_rgba(26,26,26,0.06)] hover:border-[#1a1a1a]"
    >
      <Trash2 size={16} className="text-[#525252]" />
      <span className="font-bold text-[#1a1a1a]">Trash</span>
      <span className="text-[#737373]">
        {n} deleted package{n === 1 ? "" : "s"} with {n === 1 ? "its" : "their"} vouchers. Kept 7 days.
      </span>
      <span className="ml-auto font-semibold text-[#1a1a1a]">Open →</span>
    </Link>
  );
}
