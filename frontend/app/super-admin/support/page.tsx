"use client";

// Super admin -> Help tickets: questions from business owners and agents, answered with text, pictures,
// voice notes and video calls. The second tab is the AI that answers owners' questions by itself.

import { useState } from "react";

import { newPeriod, selBounds, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { CONNECTIONS, type Connections } from "../connections";
import { DateBar } from "../DateBar";
import { Badge, PageInfo, useApi } from "../ui";
import { AiCard } from "./AiCard";
import { Tickets } from "./Tickets";

export default function SuperSupportPage() {
  const [tab, setTab] = useState<"tickets" | "ai">("tickets");
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const connections = useApi<Connections>(CONNECTIONS, 60000);
  const ai = connections.data?.ai;
  const range = selBounds(period, nowMs);
  const tabs = ([["tickets", "Help tickets"], ["ai", "AI support"]] as const).map(([id, label]) => (
    <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} data-testid={`support-tab-${id}`} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold ${tab === id ? "bg-primary text-on-primary" : "border border-line-strong bg-surface text-ink-2 hover:bg-soft"}`}>
      {label}
      {id === "ai" && ai && tab !== "ai" && <Badge tone={ai.connected && ai.on ? "green" : "amber"}>{!ai.connected ? "Needs a key" : ai.on ? "On" : "Off"}</Badge>}
    </button>
  ));
  return (
    <section data-testid="super-support">
      <PageInfo>Business owners write here from their Help &amp; Support page, and agents from their Support Tickets page. Open a ticket to reply, send a picture or voice note, or start a video call, then mark it solved. The dates show tickets that were opened or written in then. AI support answers owners&apos; questions by itself, once its key is added.</PageInfo>
      {tab === "tickets" ? (
        <>
          <DateBar value={period} onChange={setPeriod} nowMs={nowMs} testId="tickets-period">{tabs}</DateBar>
          <Tickets inPeriod={period.id === "all" ? undefined : (ms) => ms >= range.start && ms < range.end} onAllTime={() => setPeriod(newPeriod("all"))} />
        </>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2">{tabs}</div>
          <AiCard />
        </>
      )}
    </section>
  );
}
