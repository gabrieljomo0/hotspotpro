"use client";

// The agent's home, laid out like the business owner's dashboard: a header with the period
// filter, quick actions, big figure cards, then the sales trend and the live sections.
// Everything here follows what the owner allowed this agent: a section they may not use is
// simply not shown (no locked placeholders).

import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { Banknote, BarChart3, MessageCircle, Package, Signal, Ticket, Users, Wallet } from "lucide-react";

import { sym } from "@/components/dashboard/shared/currency";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import type { ActiveUser, RouterInfo } from "@/components/dashboard/data/dashboard-data";

import { useAgentPeriodSales } from "./SalesOverview";
import { formatGB, parseDataSize } from "./realData";

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Grid columns for a row of `n` cards, so a row is always filled (no empty slots). */
export function colsFor(n: number) {
  if (n <= 1) return "";
  if (n === 2) return "sm:grid-cols-2";
  if (n === 3) return "sm:grid-cols-2 lg:grid-cols-3";
  if (n === 4) return "sm:grid-cols-2 xl:grid-cols-4";
  return "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5";
}

const CARD = "rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]";

/** Title, welcome line and (when the agent may see sales) the period filter, as on the owner's dashboard. */
export function AgentHomeHeader({
  agent,
  place,
  period,
  onPeriodChange,
  showPeriod,
}: {
  agent: AgentProfile;
  place: string;
  period: RevenuePeriod;
  onPeriodChange: (p: RevenuePeriod) => void;
  showPeriod: boolean;
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
      <div>
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Dashboard</h1>
        <p className="mt-2 text-sm text-muted md:text-base">
          Welcome back, {agent.name.split(" ")[0]}! Here&apos;s what&apos;s happening on {place}.
        </p>
      </div>
      {showPeriod && (
        <RevenuePeriodPicker period={period} onChange={(next) => onPeriodChange({ ...next, timeFrom: "", timeTo: "" })} align="end" testId="sales-period" />
      )}
    </div>
  );
}

type Action = { title: string; subtitle: string; icon: ComponentType<{ size?: number }>; href?: string; onClick?: () => void };

/** Shortcuts to what the agent may do, in the owner dashboard's quick-action style. */
export function AgentQuickActions({ agent, onOpenTopUp }: { agent: AgentProfile; onOpenTopUp: () => void }) {
  const can = (k: string) => agent.permissions[k] === "Allowed";
  const base = `/agent-portal/${agent.id}`;
  const actions: Action[] = [
    ...(can("voucher.generate") || can("voucher.view") ? [{ title: can("voucher.generate") ? "Generate Vouchers" : "Vouchers", subtitle: can("voucher.generate") ? "Make and print vouchers" : "Your vouchers", icon: Ticket, href: `${base}/vouchers` }] : []),
    ...(can("packages.view") ? [{ title: "Packages", subtitle: "What you can sell", icon: Package, href: `${base}/packages` }] : []),
    ...(can("users.view") ? [{ title: "Active Users", subtitle: "Customers on your router", icon: Users, href: `${base}/users` }] : []),
    ...(can("sales.viewOwn") ? [{ title: "Sales & Revenue", subtitle: "Every sale you made", icon: BarChart3, href: `${base}/sales` }] : []),
    ...(agent.allowWalletTopUp ? [{ title: "Fund Wallet", subtitle: "Add money to buy vouchers", icon: Wallet, onClick: onOpenTopUp }] : []),
    { title: "Messages", subtitle: "Chat with your admin", icon: MessageCircle, href: `${base}/messages` },
  ].slice(0, 5);
  const cls =
    "group flex min-h-[96px] items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition-all duration-300 hover:-translate-y-1 hover:border-focus hover:shadow-lg";
  return (
    <section data-testid="agent-quick-actions" className={`grid gap-4 ${colsFor(actions.length)}`}>
      {actions.map((a) => {
        const Icon = a.icon;
        const inner = (
          <>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-tint text-ink transition-transform duration-300 group-hover:scale-105">
              <Icon size={23} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{a.title}</p>
              <p className="mt-1 truncate text-xs text-muted">{a.subtitle}</p>
            </div>
          </>
        );
        return a.href ? (
          <Link key={a.title} href={a.href} className={cls}>{inner}</Link>
        ) : (
          <button key={a.title} type="button" onClick={a.onClick} className={cls}>{inner}</button>
        );
      })}
    </section>
  );
}

function Figure({ title, value, detail, icon: Icon, testId, href, tone = "bg-tint text-ink" }: { title: string; value: string; detail: ReactNode; icon: ComponentType<{ size?: number }>; testId?: string; href?: string; tone?: string }) {
  const body = (
    <div className="flex items-center gap-4">
      <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${tone}`}>
        <Icon size={27} />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted">{title}</p>
        <p className="mt-2 truncate text-2xl font-bold" data-testid={testId ? `${testId}-value` : undefined}>{value}</p>
        <div className="mt-3 text-xs text-muted">{detail}</div>
      </div>
    </div>
  );
  const cls = `${CARD} min-h-[150px] p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg`;
  return href ? (
    <Link href={href} data-testid={testId} className={cls}>{body}</Link>
  ) : (
    <article data-testid={testId} className={cls}>{body}</article>
  );
}

/** The big figure cards: sales and commission for the chosen period, wallet, customers online, router. */
export function AgentFigures({
  agent,
  period,
  scopedUsers,
  router,
  showRouterName,
  showCommission,
}: {
  agent: AgentProfile;
  period: RevenuePeriod;
  scopedUsers: ActiveUser[];
  router: RouterInfo | undefined;
  showRouterName: boolean;
  showCommission: boolean;
}) {
  const can = (k: string) => agent.permissions[k] === "Allowed";
  const { error, total, count, rate, commission } = useAgentPeriodSales(agent, period);
  const base = `/agent-portal/${agent.id}`;
  const online = scopedUsers.filter((u) => u.status === "Online" || u.status === "Idle").length;
  const data = scopedUsers.reduce((n, u) => n + parseDataSize(u.dataUsed), 0);
  const routerUp = router ? router.status === "Online" : null;
  const when = error ?? periodLabel(period);

  const n = 2 + (can("sales.viewOwn") ? 1 : 0) + (can("users.view") || can("users.viewSessions") ? 1 : 0);
  return (
    <section data-testid="agent-figures" className={`mt-5 grid gap-4 ${colsFor(n)}`}>
      {can("sales.viewOwn") && (
        <Figure
          title={can("sales.viewTeam") ? "Team sales" : "Sales"}
          value={`${sym()} ${money(error ? 0 : total)}`}
          detail={
            <>
              <span data-testid="period-summary">{error ? when : `${count} voucher${count === 1 ? "" : "s"} sold · ${when}`}</span>
              {showCommission && (
                <span data-testid="figure-commission" className="mt-1 block font-medium text-ink">
                  Commission ({rate}%): {sym()} {money(error ? 0 : commission)}
                </span>
              )}
            </>
          }
          icon={Banknote}
          testId="figure-sales"
          href={`${base}/sales`}
        />
      )}
      <Figure
        title="Wallet"
        value={`${sym()} ${money(agent.walletBalance)}`}
        detail={agent.requiresWalletFunding ? "Vouchers you make are paid from it" : "Your balance with the business"}
        icon={Wallet}
        testId="figure-wallet"
      />
      {(can("users.view") || can("users.viewSessions")) && (
        <Figure
          title="Users online"
          value={String(online)}
          detail={`${scopedUsers.length} on your router · ${formatGB(data)} used`}
          icon={Users}
          testId="figure-online"
          href={can("users.view") ? `${base}/users` : undefined}
        />
      )}
      <Figure
        title="Router"
        value={router ? (routerUp ? "Online" : "Offline") : "Not assigned"}
        detail={router ? `${showRouterName ? router.name.split(" (")[0] : "Your router"}${router.lastSeen && !routerUp ? ` · last seen ${router.lastSeen}` : ""}` : "Ask your admin to assign you a router"}
        icon={Signal}
        testId="figure-router"
        tone={routerUp === false ? "bg-red-50 text-red-600" : "bg-tint text-ink"}
      />
    </section>
  );
}
