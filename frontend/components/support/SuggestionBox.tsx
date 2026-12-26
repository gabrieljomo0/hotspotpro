"use client";

// "Suggest a feature", from the round help button at the bottom right of the business dashboard.
// A suggestion can be typed, spoken (a voice note) or shown (a short video, recorded here or picked
// from the phone). It reaches HotspotPro as a support ticket marked "Feature suggestion", so the
// super admin reads it in Support and can reply, and the owner sees the reply under Help & support.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useRef, useState } from "react";
import { Lightbulb, Mic, Send, Square, Trash2, Video, X } from "lucide-react";

import { askMedia } from "@/components/chat/askMedia";
import { upload, type ChatFile } from "@/components/chat/Chat";

const MAX_BYTES = 4 * 1024 * 1024;
const VOICE_MAX_S = 120;
const VIDEO_MAX_S = 30;
export const SUGGESTION_PREFIX = "Feature suggestion";

type Clip = { blob: Blob; url: string; kind: "audio" | "video"; name: string };

/** The recording types this browser can make (Safari records mp4, the rest webm). */
function pickType(kind: "audio" | "video") {
  const options = kind === "audio" ? ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"] : ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  return options.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

export function SuggestionBox({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [clips, setClips] = useState<Clip[]>([]);
  const [recording, setRecording] = useState<"audio" | "video" | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const live = useRef<HTMLVideoElement>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsed = useRef(0);
  const picker = useRef<HTMLInputElement>(null);

  // Let go of the microphone / camera and the preview addresses when the box closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !recording && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, recording]);
  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((t) => t.stop());
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );
  // Kept in a list of its own: letting go of them each time a recording is added would break the earlier ones.
  const addresses = useRef<string[]>([]);
  useEffect(() => { const made = addresses.current; return () => made.forEach((url) => URL.revokeObjectURL(url)); }, []);

  function addClip(blob: Blob, kind: Clip["kind"], name: string) {
    if (blob.size > MAX_BYTES) {
      setError(`That ${kind === "audio" ? "voice note" : "video"} is over 4 MB. Make it shorter.`);
      return;
    }
    const url = URL.createObjectURL(blob);
    addresses.current.push(url);
    setClips((list) => [...list, { blob, url, kind, name }]);
  }

  function removeClip(i: number) {
    setClips((list) => list.filter((_, j) => j !== i));
  }

  async function start(kind: "audio" | "video") {
    setError("");
    const media = await askMedia(kind);
    if (typeof media === "string") {
      setError(media);
      return;
    }
    try {
      stream.current = media;
      if (kind === "video" && live.current) {
        live.current.srcObject = media;
        void live.current.play().catch(() => undefined);
      }
      const type = pickType(kind);
      const rec = new MediaRecorder(media, { ...(type ? { mimeType: type } : {}), ...(kind === "video" ? { videoBitsPerSecond: 600_000, audioBitsPerSecond: 64_000 } : { audioBitsPerSecond: 48_000 }) });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        stream.current = null;
        if (live.current) live.current.srcObject = null;
        const blob = new Blob(chunks, { type: rec.mimeType || type || (kind === "audio" ? "audio/webm" : "video/webm") });
        if (blob.size) addClip(blob, kind, kind === "audio" ? "Voice note" : "Video");
      };
      recorder.current = rec;
      rec.start(1000);
      setRecording(kind);
      setSeconds(0);
      elapsed.current = 0;
      const limit = kind === "audio" ? VOICE_MAX_S : VIDEO_MAX_S;
      timer.current = setInterval(() => {
        elapsed.current += 1;
        setSeconds(elapsed.current);
        if (elapsed.current >= limit) stop();
      }, 1000);
    } catch {
      media.getTracks().forEach((t) => t.stop());
      setError("The recording did not start. Type your idea, or pick a video file instead.");
    }
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    recorder.current = null;
    setRecording(null);
  }

  async function send() {
    if (!text.trim() && clips.length === 0) {
      setError("Type your idea, or add a voice note or a video.");
      return;
    }
    setBusy(true);
    setError("");
    const files: ChatFile[] = [];
    for (const c of clips) {
      const result = await upload(c.blob, c.name);
      if (typeof result === "string") {
        setBusy(false);
        setError(result);
        return;
      }
      files.push(result);
    }
    const words = text.trim().replace(/\s+/g, " ");
    const subject = `${SUGGESTION_PREFIX}: ${words ? words.slice(0, 80) : clips.some((c) => c.kind === "video") ? "video" : "voice note"}`;
    const body = words || (clips.length > 1 ? "My suggestion is in the attached recordings." : "My suggestion is in the attached recording.");
    const r = await fetch("/api/support", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subject, text: body, files }) }).catch(() => null);
    const out = (await r?.json().catch(() => null)) as { message?: string } | null;
    setBusy(false);
    if (!r?.ok) {
      setError(out?.message ?? "Could not send it. Check the connection and try again.");
      return;
    }
    setSent(true);
  }

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const tool = "inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 p-3 print:hidden sm:items-center" role="dialog" aria-modal="true" aria-label="Suggest a feature" data-testid="suggestion-box">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => !recording && onClose()} />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl bg-surface shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <p className="flex items-center gap-2 text-lg font-black text-ink">
            <Lightbulb size={19} /> Suggest a feature
          </p>
          <button type="button" onClick={() => { stop(); onClose(); }} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>

        {sent ? (
          <div className="px-5 py-8 text-center" data-testid="suggestion-sent">
            <p className="text-base font-bold text-ink">Thank you. Your idea reached the HotspotPro team.</p>
            <p className="mt-1 text-sm text-muted">Any reply shows under Help &amp; support.</p>
            <button type="button" onClick={onClose} className="mt-5 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover">
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-3 px-5 py-4">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="What should HotspotPro do for you? Type it, or record it below."
              className="w-full resize-none rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-focus"
              data-testid="suggestion-text"
            />

            <video ref={live} muted playsInline className={recording === "video" ? "w-full rounded-xl bg-black" : "hidden"} />

            {recording ? (
              <div className="flex items-center gap-3 rounded-xl bg-soft px-3 py-2.5">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full" style={{ background: "#dc2626" }} />
                <span className="text-sm font-semibold text-ink">
                  Recording {recording === "audio" ? "voice" : "video"} · {mmss(seconds)} / {mmss(recording === "audio" ? VOICE_MAX_S : VIDEO_MAX_S)}
                </span>
                <button type="button" onClick={stop} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary" data-testid="suggestion-stop">
                  <Square size={12} /> Stop
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={tool} onClick={() => void start("audio")} disabled={busy} data-testid="suggestion-voice">
                  <Mic size={14} /> Record voice
                </button>
                <button type="button" className={tool} onClick={() => void start("video")} disabled={busy} data-testid="suggestion-video">
                  <Video size={14} /> Record video
                </button>
                <button type="button" className={tool} onClick={() => picker.current?.click()} disabled={busy}>
                  Pick a video or voice file
                </button>
                <input
                  ref={picker}
                  type="file"
                  accept="video/*,audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) addClip(f, f.type.startsWith("audio/") ? "audio" : "video", f.name);
                    e.target.value = "";
                  }}
                />
              </div>
            )}

            {clips.length > 0 && (
              <ul className="space-y-2" data-testid="suggestion-clips">
                {clips.map((c, i) => (
                  <li key={c.url} className="flex items-center gap-2">
                    {c.kind === "audio" ? <audio controls src={c.url} className="h-9 min-w-0 flex-1" /> : <video controls src={c.url} className="max-h-40 min-w-0 flex-1 rounded-lg" />}
                    <button type="button" aria-label="Remove" onClick={() => confirmThen("Remove this recording?", "Remove", () => removeClip(i))} className="rounded-lg p-1.5 text-muted hover:bg-soft">
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {error && <p className="text-sm" style={{ color: "#dc2626" }}>{error}</p>}

            <div className="flex items-center justify-between gap-3 pt-1">
              <p className="text-xs text-muted">Voice up to 2 min, video up to 30 s (4 MB each).</p>
              <button
                type="button"
                onClick={() => void send()}
                disabled={busy || !!recording}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
                data-testid="suggestion-send"
              >
                <Send size={15} /> {busy ? "Sending…" : "Send idea"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
