"use client";

// Agent dashboard -> Messages: chat with the business that runs this agent (text, pictures,
// voice notes, short videos, video calls). Messages the admin sends show here and on the bell.

import { use, useEffect } from "react";
import { MessageCircle } from "lucide-react";

import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { ChatThread, postJson, usePoll, type ChatMessage } from "@/components/chat/Chat";
import type { AgentProfile } from "@/components/dashboard/shared/types";

type Thread = { messages: ChatMessage[]; readAgent: number };

function MessagesBody({ agent }: { agent: AgentProfile }) {
  const url = `/api/chat?agentId=${encodeURIComponent(agent.id)}`;
  const { data, error, reload } = usePoll<{ thread: Thread; unread?: number }>(url, 4000);
  const messages = data?.thread.messages ?? [];
  const lastFromAdmin = [...messages].reverse().find((m) => m.from === "admin")?.at ?? 0;

  // Opening the page marks the admin's messages as read (agents only; the server ignores others).
  useEffect(() => {
    if (lastFromAdmin) void postJson("/api/chat", {}, "PATCH").then(() => window.dispatchEvent(new Event("hp-chat-read")));
  }, [lastFromAdmin]);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-soft text-ink"><MessageCircle size={20} /></span>
        <div>
          <h1 className="text-xl font-black text-ink">Messages</h1>
          <p className="text-sm text-muted">Talk to your admin: type, send a picture or a voice note, or start a video call. Replies show here and on the bell.</p>
        </div>
      </div>
      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        {error && !data && <p className="p-4 text-sm text-red-600">Could not load your messages. Check your connection.</p>}
        <ChatThread
          messages={messages}
          mine={(m) => m.from === "agent"}
          nameOf={() => "Admin"}
          empty="No messages yet. Ask your admin anything here."
          onSend={async (input) => {
            const problem = await postJson("/api/chat", { agentId: agent.id, ...input });
            if (!problem) await reload();
            return problem;
          }}
        />
      </section>
    </div>
  );
}

export default function AgentMessagesPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return <AgentPortalPage agentId={agentId} featureLabel="Messages" render={(agent) => <MessagesBody agent={agent} />} />;
}
