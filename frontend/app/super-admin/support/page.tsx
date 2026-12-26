"use client";

// Super admin -> Help tickets: questions from business owners, answered with text, pictures,
// voice notes and video calls. Owners see the replies on their Help & Support page.

import { TicketDesk } from "@/components/chat/TicketDesk";
import { PageInfo } from "../ui";
import { AiCard } from "./AiCard";

export default function SuperSupportPage() {
  return (
    <section className="space-y-4" data-testid="super-support">
      <PageInfo>Business owners write here from their Help &amp; Support page, and agents from their Support Tickets page. Reply, send a picture or voice note, or start a video call, then mark the ticket solved.</PageInfo>
      <AiCard />
      <TicketDesk side="super" />
    </section>
  );
}
