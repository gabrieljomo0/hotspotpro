"use client";

// Everything under the number cards: Active Users, Revenue, Network Status, then what happened last.
// List: each across the whole page, with every detail. Cards: small and simple, two side by side.

import { useEffect, useRef } from "react";
import { LayoutGrid, Rows3 } from "lucide-react";
import { ActiveUsersCard } from "../active-users/ActiveUsersCard";
import { NetworkStatusCard } from "../routers/NetworkStatusCard";
import { ChoiceSwitch } from "../shared/ChoiceSwitch";
import { keptBack, useMe } from "../shared/useMe";
import { useRememberedChoice } from "../shared/useRememberedChoice";
import { RecentActivityCard } from "./RecentActivityCard";
import { RevenueChart } from "./RevenueChart";
import { ActiveUsersSimple, NetworkSimple } from "./SimpleCards";

const VIEWS = [{ key: "list", label: "List", Icon: Rows3 }, { key: "cards", label: "Cards", Icon: LayoutGrid }] as const;

export function DashboardSections() {
  const [view, setView] = useRememberedChoice("hotspotpro:home-view", ["list", "cards"]);
  const noMoney = keptBack(useMe(), "/dashboards/revenue");
  // "View all" on a card: the list opens at that section, once it is on the screen.
  const goTo = useRef<string | null>(null);
  useEffect(() => {
    if (view !== "list" || !goTo.current) return;
    document.getElementById(goTo.current)?.scrollIntoView({ block: "start" });
    goTo.current = null;
  }, [view]);
  const showList = (id: string) => {
    goTo.current = id;
    setView("list");
  };
  return (
    <>
      <div className="mt-5 flex justify-end">
        <ChoiceSwitch label="How the dashboard looks" value={view} options={VIEWS} onPick={setView} testId="home-view" />
      </div>
      <div data-testid="home-sections" className={`mt-3 grid gap-5 [&>*]:min-w-0 ${view === "cards" ? "lg:grid-cols-2" : ""}`}>
        {view === "cards" ? (
          <>
            <ActiveUsersSimple onViewAll={() => showList("home-users")} />
            {!noMoney && <RevenueChart simple />}
            <NetworkSimple onViewAll={() => showList("home-network")} />
            <RecentActivityCard simple />
          </>
        ) : (
          <>
            <div id="home-users" className="scroll-mt-24"><ActiveUsersCard /></div>
            {!noMoney && <RevenueChart />}
            <div id="home-network" className="scroll-mt-24"><NetworkStatusCard /></div>
            <RecentActivityCard />
          </>
        )}
      </div>
    </>
  );
}
