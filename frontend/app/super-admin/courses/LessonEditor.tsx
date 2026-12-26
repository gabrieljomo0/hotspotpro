"use client";

// The lessons of one course: title, a video link (YouTube or any web address) and written notes.
// Learners on the course open them in their learning dashboard.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { api, inputClass, primaryButton, quietButton } from "../ui";

export type Lesson = { id?: string; title: string; videoUrl?: string; notes?: string; preview?: boolean };

export function LessonEditor({ courseId, initial, onSaved, onClose }: {
  courseId: string;
  initial: Lesson[];
  onSaved: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [lessons, setLessons] = useState<Lesson[]>(initial.length ? initial : [{ title: "", videoUrl: "", notes: "" }]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const change = (i: number, patch: Partial<Lesson>) => setLessons((list) => list.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const move = (i: number, d: -1 | 1) =>
    setLessons((list) => {
      const next = [...list];
      const j = i + d;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const rows = lessons.filter((l) => l.title.trim() || l.videoUrl?.trim() || l.notes?.trim());
      await api("/api/super/courses", { method: "POST", body: JSON.stringify({ action: "lessons", id: courseId, lessons: rows }) });
      setMessage({ ok: true, text: `Saved ${rows.length} lesson${rows.length === 1 ? "" : "s"}.` });
      await onSaved();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-line bg-soft p-4" data-testid="lesson-editor">
      <p className="text-sm font-semibold text-ink">Lessons</p>
      <p className="text-xs text-muted">
        Paste a YouTube, TikTok, Vimeo (or any) video link and/or write notes. Tick &quot;Free preview&quot; on a lesson anyone may watch before paying.
      </p>
      <ol className="mt-3 space-y-3">
        {lessons.map((l, i) => (
          <li key={l.id ?? `new-${i}`} className="rounded-lg border border-line bg-surface p-3">
            <div className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-sm font-bold text-muted">{i + 1}.</span>
              <input className={inputClass} placeholder="Lesson title" maxLength={150} value={l.title} onChange={(e) => change(i, { title: e.target.value })} data-testid="lesson-title" />
              <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
              <button type="button" className={quietButton} aria-label="Move down" disabled={i === lessons.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
              <button type="button" className={quietButton} aria-label="Remove lesson" onClick={() => confirmThen(`Remove ${l.title ? `the lesson "${l.title}"` : "this lesson"}? It is gone once you save.`, "Remove", () => setLessons((list) => list.filter((_, j) => j !== i)))}><Trash2 size={14} /></button>
            </div>
            <input className={`${inputClass} mt-2`} placeholder="Video link (optional), e.g. https://youtu.be/…" value={l.videoUrl ?? ""} onChange={(e) => change(i, { videoUrl: e.target.value })} data-testid="lesson-video" />
            <textarea className={`${inputClass} mt-2 h-20 py-2`} placeholder="Notes (optional)" maxLength={20000} value={l.notes ?? ""} onChange={(e) => change(i, { notes: e.target.value })} />
            <label className="mt-2 flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={!!l.preview} onChange={(e) => change(i, { preview: e.target.checked })} data-testid="lesson-preview" />
              Free preview (anyone can watch this lesson before paying)
            </label>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={quietButton} onClick={() => setLessons((list) => [...list, { title: "", videoUrl: "", notes: "" }])}>
          <Plus size={14} /> Add lesson
        </button>
        <button type="button" className={primaryButton} disabled={busy} onClick={save} data-testid="lessons-save">Save lessons</button>
        <button type="button" className={quietButton} onClick={onClose}>Close</button>
        {message && <p className={`text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
      </div>
    </div>
  );
}
