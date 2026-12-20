// The row of stat cards near the top of the dashboard — computed from the
// agent's own customers (real ActiveUser records), not sample data.
import type { ReactNode } from "react";
import { Users, Wifi, Activity, CircleDot } from "lucide-react";

import type { ActiveUser } from "../dashboard/data/dashboard-data";
import { parseDataSize, formatGB } from "./realData";

export function SummaryCards({
  scopedUsers,
  salesCard = null,
}: {
  /** The agent's own customers (signed in with this agent's vouchers). */
  scopedUsers: ActiveUser[];
  // When the agent may see sales, one compact sales card (total, vouchers,
  // commission) takes the place of "Total Sessions" and "Expiring Soon".
  salesCard?: ReactNode;
}) {
  const online = scopedUsers.filter((u) => u.status === "Online" || u.status === "Idle").length;
  const totalSessions = scopedUsers.length;
  const totalDataGb = scopedUsers.reduce((sum, u) => sum + parseDataSize(u.dataUsed), 0);
  const expiringSoon = scopedUsers.filter((u) => u.status === "Expiring Soon").length;

  const cards = [
    {
      title: "Users Online",
      value: String(online),
      subtitle: "Now connected",
      icon: Users,
      iconClass: "bg-soft text-ink",
    },
    {
      title: "Total Sessions",
      value: String(totalSessions),
      subtitle: "Your customers",
      icon: Wifi,
      iconClass: "bg-soft text-ink",
    },
    {
      title: "Active Data Usage",
      value: formatGB(totalDataGb),
      subtitle: "Your customers, all-time",
      icon: Activity,
      iconClass: "bg-soft text-ink-2",
    },
    {
      title: "Expiring Soon",
      value: String(expiringSoon),
      subtitle: "Within 30 minutes",
      icon: CircleDot,
      iconClass: "bg-soft text-ink",
    },
  ].filter((card) => !(salesCard && (card.title === "Total Sessions" || card.title === "Expiring Soon")));

  // One row on a normal screen: four slots (the sales card takes two).
  return (
    <section data-testid="summary-cards" className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.slice(0, 1).map((card) => (
        <SmallCard key={card.title} card={card} />
      ))}
      {salesCard}
      {cards.slice(1).map((card) => (
        <SmallCard key={card.title} card={card} />
      ))}
    </section>
  );
}

function SmallCard({
  card,
}: {
  card: { title: string; value: string; subtitle: string; icon: typeof Users; iconClass: string };
}) {
  const Icon = card.icon;
  return (
    <article className="min-w-0 rounded-xl bg-surface p-3 shadow-sm">
      <div className="flex items-start gap-2.5">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${card.iconClass}`}>
          <Icon size={18} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted">{card.title}</p>
          <p className="mt-0.5 truncate text-lg font-black leading-tight">{card.value}</p>
          <p className="mt-0.5 truncate text-[11px] text-muted">{card.subtitle}</p>
        </div>
      </div>
    </article>
  );
}
