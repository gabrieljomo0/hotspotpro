"use client";

// One chat screen, used for agent <-> business messages, business <-> HotspotPro help tickets and the
// super admin's replies. Text, pictures, voice notes, short videos, PDFs and video-call links.
// It keeps itself fresh by asking the server every few seconds while the page is open.

import { withView } from "@/lib/tabView";
import { askMedia } from "./askMedia";
import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Loader2, Mic, Paperclip, Send, Square, Video, X } from "lucide-react";

export type ChatFile = { id: string; kind: "image" | "audio" | "video" | "file"; name: string; type: string; size: number };
export type ChatMessage = { id: string; from: string; by?: string; text: string; files?: ChatFile[]; call?: string; at: number };
export type SendInput = { text: string; files: ChatFile[]; startCall?: boolean };

const MAX = 4 * 1024 * 1024;
const fileUrl = (id: string) => withView(`/api/chat/file?id=${encodeURIComponent(id)}`);
const kindOf = (type: string): ChatFile["kind"] => (type.startsWith("image/") ? "image" : type.startsWith("audio/") ? "audio" : type.startsWith("video/") ? "video" : "file");

export function when(ms: number) {
  const d = new Date(ms);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Ask the server for something every `ms` while the tab is visible. */
export function usePoll<T>(url: string | null, ms = 4000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    if (!url) return;
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setError(true);
    setError(false);
    setData((await r.json()) as T);
  }, [url]);
  useEffect(() => {
    if (!url) return;
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, ms);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [url, ms, load]);
  return { data, error, reload: load };
}

/** Make a big photo smaller before sending (longest side 1600px, JPEG). */
async function shrinkImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.size < 600 * 1024) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  return blob ?? file;
}

export async function upload(blob: Blob, name: string, query = ""): Promise<ChatFile | string> {
  if (blob.size > MAX) return `${name} is too big (4 MB at most).`;
  const type = blob.type || "application/octet-stream";
  const r = await fetch(`/api/chat/file${query}`, { method: "POST", headers: { "content-type": type }, body: blob }).catch(() => null);
  const body = (await r?.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!r?.ok || !body?.id) return body?.message ?? `Could not send ${name}.`;
  return { id: body.id, kind: kindOf(type), name, type, size: blob.size };
}

function Attachment({ file }: { file: ChatFile }) {
  if (file.kind === "image")
    return (
      <a href={fileUrl(file.id)} target="_blank" rel="noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={fileUrl(file.id)} alt={file.name || "Picture"} className="max-h-60 max-w-full rounded-lg object-cover" />
      </a>
    );
  if (file.kind === "audio") return <audio controls src={fileUrl(file.id)} className="h-10 w-64 max-w-full" />;
  if (file.kind === "video") return <video controls src={fileUrl(file.id)} className="max-h-64 max-w-full rounded-lg" />;
  return (
    <a href={fileUrl(file.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-surface/70 px-2 py-1 text-xs font-semibold underline">
      <FileText size={14} /> {file.name || "File"}
    </a>
  );
}

export function ChatThread({
  messages,
  mine,
  nameOf,
  onSend,
  placeholder = "Type a message",
  empty = "No messages yet. Say hello.",
  disabled,
  allowCall = true,
  className = "h-[60vh]",
  uploadQuery = "",
}: {
  messages: ChatMessage[];
  mine: (m: ChatMessage) => boolean;
  nameOf: (m: ChatMessage) => string;
  onSend: (input: SendInput) => Promise<string | null>;
  placeholder?: string;
  empty?: string;
  disabled?: string;
  allowCall?: boolean;
  className?: string;
  /** Added to the upload address, e.g. "?ticket=<id>" so a super admin's file belongs to that business. */
  uploadQuery?: string;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<ChatFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState<{ rec: MediaRecorder; started: number } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const last = messages[messages.length - 1]?.id;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [last]);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - recording.started) / 1000)), 500);
    return () => clearInterval(t);
  }, [recording]);

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    for (const f of [...list].slice(0, 6)) {
      const done = await upload(await shrinkImage(f), f.name, uploadQuery);
      if (typeof done === "string") setError(done);
      else setFiles((cur) => [...cur, done]);
    }
    setBusy(false);
  }

  async function toggleVoice() {
    if (recording) {
      recording.rec.stop();
      return;
    }
    setError(null);
    const stream = await askMedia("audio");
    if (typeof stream === "string") return setError(stream);
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(null);
      const blob = new Blob(chunks, { type: (rec.mimeType || "audio/webm").split(";")[0] });
      setBusy(true);
      const done = await upload(blob, "Voice note", uploadQuery);
      setBusy(false);
      if (typeof done === "string") setError(done);
      else setFiles((cur) => [...cur, done]);
    };
    rec.start();
    setSeconds(0);
    setRecording({ rec, started: Date.now() });
    setTimeout(() => rec.state === "recording" && rec.stop(), 3 * 60 * 1000);
  }

  async function send(startCall = false) {
    if (busy || (!startCall && !text.trim() && !files.length)) return;
    setBusy(true);
    setError(null);
    const problem = await onSend({ text: startCall && !text.trim() ? "Started a video call. Press Join to talk." : text, files, startCall });
    setBusy(false);
    if (problem) return setError(problem);
    setText("");
    setFiles([]);
  }

  return (
    <div className={`flex min-h-0 flex-col ${className}`} data-testid="chat">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" data-testid="chat-messages">
        {messages.length === 0 && <p className="py-10 text-center text-sm text-muted">{empty}</p>}
        {messages.map((m) => {
          const me = mine(m);
          return (
            <div key={m.id} className={`flex ${me ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] space-y-1.5 rounded-2xl px-3.5 py-2 text-sm sm:max-w-[70%] ${me ? "rounded-br-md bg-primary text-on-primary" : "rounded-bl-md bg-soft text-ink"}`}>
                <p className={`text-[11px] font-semibold ${me ? "opacity-80" : "text-muted"}`}>
                  {me ? "You" : nameOf(m)} · {when(m.at)}
                </p>
                {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                {m.files?.map((f) => <Attachment key={f.id} file={f} />)}
                {m.call && (
                  <a href={m.call} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-bold text-ink ring-1 ring-line hover:bg-soft" data-testid="chat-join-call">
                    <Video size={14} /> Join video call
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {disabled ? (
        <p className="border-t border-line-soft px-4 py-3 text-center text-xs text-muted">{disabled}</p>
      ) : (
        <div className="border-t border-line-soft p-3">
          {(files.length > 0 || error) && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {files.map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-xs text-ink-2">
                  {f.kind === "image" ? <ImageIcon size={12} /> : f.kind === "audio" ? <Mic size={12} /> : f.kind === "video" ? <Video size={12} /> : <FileText size={12} />}
                  {f.name || f.kind}
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((x) => x.id !== f.id))} className="text-faint hover:text-ink">
                    <X size={12} />
                  </button>
                </span>
              ))}
              {error && <span className="text-xs font-semibold text-red-600" role="alert">{error}</span>}
            </div>
          )}
          <div className="flex items-end gap-1.5">
            <input ref={pickRef} type="file" multiple accept="image/*,video/*,audio/*,application/pdf" className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} data-testid="chat-file-input" />
            <button type="button" onClick={() => pickRef.current?.click()} title="Send a picture, video or file" aria-label="Attach a picture, video or file" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink">
              <Paperclip size={18} />
            </button>
            <button type="button" onClick={() => void toggleVoice()} title={recording ? "Stop and attach" : "Record a voice note"} aria-label={recording ? "Stop recording" : "Record a voice note"} className={`grid h-10 shrink-0 place-items-center rounded-lg px-2.5 ${recording ? "bg-red-600 text-white" : "text-muted hover:bg-soft hover:text-ink"}`} data-testid="chat-voice">
              {recording ? (
                <span className="flex items-center gap-1 text-xs font-bold"><Square size={12} /> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
              ) : (
                <Mic size={18} />
              )}
            </button>
            {allowCall && (
              <button type="button" onClick={() => void send(true)} disabled={busy} title="Start a video call" aria-label="Start a video call" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink disabled:opacity-40" data-testid="chat-call">
                <Video size={18} />
              </button>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 4000))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              placeholder={placeholder}
              aria-label="Message"
              className="max-h-32 min-h-10 flex-1 resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-focus"
              data-testid="chat-text"
            />
            <button type="button" onClick={() => void send()} disabled={busy || (!text.trim() && !files.length)} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-40" data-testid="chat-send">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** POST helper: returns null when it worked, else the message to show. */
export async function postJson(url: string, body: unknown, method = "POST"): Promise<string | null> {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return null;
  const b = (await r?.json().catch(() => null)) as { message?: string } | null;
  return b?.message ?? "Could not send. Check your connection.";
}
