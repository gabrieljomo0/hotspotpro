// Data used by this agent's customers: the total, how many used any, and the average of those.
import { Database } from "lucide-react";

import type { ActiveUser } from "../dashboard/data/dashboard-data";
import { parseDataSize, formatGB } from "./realData";

export function DataUsageOverview({ scopedUsers }: { scopedUsers: ActiveUser[] }) {
  const used = scopedUsers.map((u) => parseDataSize(u.dataUsed)).filter((gb) => gb > 0);
  const total = used.reduce((sum, gb) => sum + gb, 0);

  return (
    <article className="rounded-2xl bg-surface p-6 shadow-sm">
      <h3 className="font-bold">Data Usage Overview</h3>

      <div className="mt-8 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-soft text-ink">
          <Database size={24} />
        </div>
        <div>
          <p className="text-sm text-muted">Total used</p>
          <p className="text-2xl font-black text-ink">{formatGB(total)}</p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
        <p className="text-muted">
          Customers
          <span className="mt-0.5 block text-base font-bold text-ink">{used.length}</span>
        </p>
        <p className="text-muted">
          Average each
          <span className="mt-0.5 block text-base font-bold text-ink">{formatGB(used.length ? total / used.length : 0)}</span>
        </p>
      </div>
    </article>
  );
}
