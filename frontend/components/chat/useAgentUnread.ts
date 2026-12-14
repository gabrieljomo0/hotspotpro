"use client";

// How many of the admin's messages this agent hasn't read yet (for the menu and the bell).
import { useEffect } from "react";
import { usePoll, type ChatMessage } from "./Chat";

export function useAgentUnread(agentId: string) {
  const { data, reload } = usePoll<{ thread: { messages: ChatMessage[]; readAgent: number } }>(agentId ? `/api/chat?agentId=${encodeURIComponent(agentId)}` : null, 15000);
  useEffect(() => {
    const again = () => void reload();
    window.addEventListener("hp-chat-read", again);
    return () => window.removeEventListener("hp-chat-read", again);
  }, [reload]);
  const t = data?.thread;
  const unread = t ? t.messages.filter((m) => m.from === "admin" && m.at > t.readAgent) : [];
  return { count: unread.length, latest: unread[unread.length - 1] ?? null };
}
