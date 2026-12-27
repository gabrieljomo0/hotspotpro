"use client";

// Super admin -> Help tickets: questions from business owners, answered with text, pictures,
// voice notes and video calls. Owners see the replies on their Help & Support page.

import { useState } from "react";

import { TicketDesk } from "@/components/chat/TicketDesk";
import { newPeriod, selBounds, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { DateBar } from "../DateBar";
import { PageInfo } from "../ui";
import { AiCard } from "./AiCard";

export default function SuperSupportPage() {
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const range = selBounds(period, nowMs);
  return (
    <section className="space-y-4" data-testid="super-support">
      <PageInfo>Business owners write here from their Help &amp; Support page, and agents from their Support Tickets page. Reply, send a picture or voice note, or start a video call, then mark the ticket solved. The dates show tickets that were opened or written in then. AI support is set up at the bottom.</PageInfo>
      <DateBar value={period} onChange={setPeriod} nowMs={nowMs} testId="tickets-period" />
      <TicketDesk side="super" inPeriod={period.id === "all" ? undefined : (ms) => ms >= range.start && ms < range.end} />
      <AiCard />
    </section>
  );
}
