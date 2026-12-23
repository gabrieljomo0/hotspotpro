// Feed of things that actually happened on this router — recent voucher
// batches this agent generated/received, plus users worth flagging
// (expiring soon, blocked) — built from real context data.
import { Ticket, UserRound, LockKeyhole } from "lucide-react";

import type { ActiveUser } from "../dashboard/data/dashboard-data";
import type { VoucherBatch } from "../dashboard/shared/types";
import { getUserId } from "../dashboard/active-users/userLinks";

export function RecentEvents({
  scopedUsers,
  recentBatches,
  agentId,
}: {
  scopedUsers: ActiveUser[];
  recentBatches: VoucherBatch[];
  agentId: string;
}) {
  const expiring = scopedUsers.filter((u) => u.status === "Expiring Soon").slice(0, 2);
  const blocked = scopedUsers.filter((u) => u.status === "Blocked").slice(0, 2);

  const events = [
    ...recentBatches.slice(0, 3).map((batch) => ({
      key: `batch-${batch.id}`,
      title: `${batch.agentId === agentId ? "You made" : "Admin sent you"} ${batch.count} voucher${batch.count === 1 ? "" : "s"}: ${batch.packageName}`,
      subtitle: `Batch ${batch.reference}`,
      time: batch.createdAt,
      icon: Ticket,
      iconClass: "bg-soft text-ink",
    })),
    ...expiring.map((u) => ({
      key: `expiring-${getUserId(u)}`,
      title: `${u.phone || "A customer"}'s package is expiring soon`,
      subtitle: `${u.package} · ${u.timeLeft} left`,
      time: "",
      icon: UserRound,
      iconClass: "bg-soft text-ink",
    })),
    ...blocked.map((u) => ({
      key: `blocked-${getUserId(u)}`,
      title: `${u.phone || "A customer"} is currently blocked`,
      subtitle: u.package,
      time: "",
      icon: LockKeyhole,
      iconClass: "bg-tint text-ink",
    })),
  ];

  return (
    <article className="rounded-2xl bg-surface p-6 shadow-sm">
      <h3 className="font-bold">Recent Events</h3>

      <div className="mt-5 space-y-4">
        {events.length === 0 ? (
          <p className="text-sm text-faint">Nothing to show yet.</p>
        ) : (
          events.map((event) => {
            const Icon = event.icon;
            return (
              <div key={event.key} className="flex items-start gap-3">
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${event.iconClass}`}>
                  <Icon size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold">{event.title}</p>
                  <p className="mt-1 truncate text-[11px] text-muted">{event.subtitle}</p>
                </div>
                {event.time && <span className="whitespace-nowrap text-[11px] text-muted">{event.time}</span>}
              </div>
            );
          })
        )}
      </div>
    </article>
  );
}
