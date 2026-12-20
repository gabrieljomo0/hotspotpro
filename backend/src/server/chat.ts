// Messages between people on HotspotPro:
//   - an agent and the business that runs them (state key "agentChats", one thread per agent);
//   - a business owner and the super admin (help tickets, kept at platform level).
// Messages are text, with optional pictures / voice notes / short videos (stored as files, see
// chatFiles below) or a video-call link. Each side has a "read up to" time for unread counts.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, getState, getTenant, platformSettings, setPlatformSettings, setState } from "./store";
import { getFile, putFile, supabaseEnabled } from "./supabaseRemote";

export type ChatFile = { id: string; kind: "image" | "audio" | "video" | "file"; name: string; type: string; size: number };
export type ChatMessage = { id: string; from: "agent" | "admin" | "owner" | "super"; by?: string; text: string; files?: ChatFile[]; call?: string; at: number };
export type AgentThread = { agentId: string; messages: ChatMessage[]; readAgent: number; readAdmin: number };
export type OwnerTicket = {
  id: string; tenantId: string; business: string; subject: string; status: "open" | "closed";
  createdAt: number; updatedAt: number; messages: ChatMessage[]; readOwner: number; readSuper: number;
  /** Set when an agent opened it (from their Support Tickets page): only that agent and the super admin see it. */
  agentId?: string; agentName?: string;
};

const KEEP = 500;
const clean = (text: unknown) => String(text ?? "").trim().slice(0, 4000);

export function newMessage(from: ChatMessage["from"], input: { text?: unknown; files?: unknown; call?: unknown; by?: string }): ChatMessage | null {
  const text = clean(input.text);
  const files = (Array.isArray(input.files) ? input.files : [])
    .filter((f): f is ChatFile => !!f && typeof (f as ChatFile).id === "string" && /^[\w/-]+$/.test((f as ChatFile).id))
    .slice(0, 6)
    .map((f): ChatFile => ({ id: f.id, kind: (["image", "audio", "video"] as const).find((k) => k === f.kind) ?? "file", name: String(f.name ?? "").slice(0, 120), type: String(f.type ?? "").slice(0, 80), size: Number(f.size) || 0 }));
  const call = typeof input.call === "string" && /^https:\/\/meet\.jit\.si\/[\w-]+$/.test(input.call) ? input.call : undefined;
  if (!text && !files.length && !call) return null;
  return { id: crypto.randomUUID(), from, by: input.by, text, files: files.length ? files : undefined, call, at: Date.now() };
}

export function newCallLink() {
  return `https://meet.jit.si/HotspotPro-${crypto.randomBytes(9).toString("hex")}`;
}

// --- Agent <-> business ---

function agentThreads(): Record<string, AgentThread> {
  return { ...((getState("agentChats")?.value as Record<string, AgentThread> | undefined) ?? {}) };
}

export function agentThread(agentId: string): AgentThread {
  return agentThreads()[agentId] ?? { agentId, messages: [], readAgent: 0, readAdmin: 0 };
}

export function agentThreadList() {
  return Object.values(agentThreads())
    .filter((t) => t.messages.length)
    .map((t) => {
      const last = t.messages[t.messages.length - 1];
      return { agentId: t.agentId, last, unread: t.messages.filter((m) => m.from === "agent" && m.at > t.readAdmin).length };
    })
    .sort((a, b) => b.last.at - a.last.at);
}

export function addAgentMessage(agentId: string, message: ChatMessage, by: string) {
  const all = agentThreads();
  const thread = all[agentId] ?? { agentId, messages: [], readAgent: 0, readAdmin: 0 };
  const side = message.from === "agent" ? "readAgent" : "readAdmin";
  all[agentId] = { ...thread, messages: [...thread.messages, message].slice(-KEEP), [side]: message.at };
  setState("agentChats", all, by);
  return all[agentId];
}

export function markAgentRead(agentId: string, side: "agent" | "admin", by: string) {
  const all = agentThreads();
  const thread = all[agentId];
  if (!thread) return;
  all[agentId] = { ...thread, [side === "agent" ? "readAgent" : "readAdmin"]: Date.now() };
  setState("agentChats", all, by);
}

// --- Business owner <-> super admin ---

export function ownerTickets(tenantId?: string): OwnerTicket[] {
  const all = platformSettings().supportTickets ?? [];
  return tenantId ? all.filter((t) => t.tenantId === tenantId) : all;
}

function saveTickets(change: (list: OwnerTicket[]) => OwnerTicket[]) {
  setPlatformSettings({ supportTickets: change(platformSettings().supportTickets ?? []).slice(0, 2000) });
}

export function openTicket(tenantId: string, subject: string, message: ChatMessage, agent?: { id: string; name: string }): OwnerTicket {
  const ticket: OwnerTicket = {
    ...(agent ? { agentId: agent.id, agentName: agent.name } : {}),
    id: crypto.randomUUID(), tenantId, business: getTenant(tenantId)?.name ?? "A business", subject: clean(subject).slice(0, 140) || "Help needed",
    status: "open", createdAt: message.at, updatedAt: message.at, messages: [message], readOwner: message.at, readSuper: 0,
  };
  saveTickets((list) => [ticket, ...list]);
  return ticket;
}

export function updateTicket(id: string, change: (t: OwnerTicket) => OwnerTicket): OwnerTicket | null {
  let found: OwnerTicket | null = null;
  saveTickets((list) => list.map((t) => (t.id === id ? (found = change(t)) : t)));
  return found;
}

export function replyTicket(id: string, message: ChatMessage) {
  return updateTicket(id, (t) => ({
    ...t, messages: [...t.messages, message].slice(-KEEP), updatedAt: message.at, status: "open",
    ...(message.from === "super" ? { readSuper: message.at } : { readOwner: message.at }),
  }));
}

// --- Files ---
// Key: "<tenantId>/<uuid>" for a business's own chats and tickets, so a request can be checked
// against the asker's business. Saved in Supabase Storage when it is set up, else on disk.

export const MAX_FILE = 4 * 1024 * 1024;

export async function saveChatFile(tenantId: string, bytes: Buffer, type: string): Promise<string | null> {
  const key = `${tenantId}/${crypto.randomUUID()}`;
  if (supabaseEnabled()) return (await putFile(key, bytes, type)) ? key : null;
  const file = path.join(DATA_DIR, "chat-files", key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  fs.writeFileSync(`${file}.type`, type);
  return key;
}

export async function readChatFile(key: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!/^[\w-]+\/[\w-]+$/.test(key)) return null;
  if (supabaseEnabled()) return getFile(key);
  const file = path.join(DATA_DIR, "chat-files", key);
  if (!fs.existsSync(file)) return null;
  return { bytes: fs.readFileSync(file), type: fs.existsSync(`${file}.type`) ? fs.readFileSync(`${file}.type`, "utf8") : "application/octet-stream" };
}
