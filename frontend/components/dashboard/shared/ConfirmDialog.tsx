"use client";

// A pop-up (not a browser prompt) that says what is about to happen and
// what comes after, and only acts when the person confirms.

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CircleHelp, X } from "lucide-react";

export function ConfirmDialog({
  open,
  title,
  subtitle,
  points,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  code,
  calm = false,
  extra,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  // Plain-language consequences, shown as a list under "What happens next".
  points: ReactNode[];
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** When set, the confirm button only works once this code is typed. */
  code?: string;
  /** Nothing is taken away or switched off: a plain question instead of a red warning. */
  calm?: boolean;
  /** A choice that goes with it, under the points. */
  extra?: ReactNode;
}) {
  const [typed, setTyped] = useState("");
  const codeOk = !code || typed.trim() === code;
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={onCancel} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-surface shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line-soft px-6 py-5">
          <div className="flex items-center gap-3">
            <span data-testid={calm ? "confirm-calm" : "confirm-danger"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${calm ? "bg-soft text-ink" : "is-off-chip"}`}>
              {calm ? <CircleHelp size={20} /> : <AlertTriangle size={20} />}
            </span>
            <div>
              <h3 id="confirm-dialog-title" className="text-base font-bold text-ink">
                {title}
              </h3>
              {subtitle && <p className="text-sm font-semibold text-ink-2">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted hover:bg-surface"
          >
            <X size={18} />
          </button>
        </div>

        {points.length > 0 && (
        <div className="px-6 py-5 text-sm">
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="font-bold text-ink">What happens next</p>
            <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-ink-2">
              {points.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ul>
          </div>
        </div>
        )}

        {extra && <div className="px-6 pb-5">{extra}</div>}

        {code && (
          <div className="px-6 pb-5 text-sm" data-testid="confirm-code">
            <p className="text-ink-2">
              To confirm, type this code: <span className="select-none rounded-md bg-soft px-2 py-0.5 font-mono text-base font-black tracking-widest text-ink">{code}</span>
            </p>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              aria-label="Confirmation code"
              placeholder="Enter the code"
              onKeyDown={(e) => e.key === "Enter" && codeOk && onConfirm()}
              className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-base tracking-widest outline-none focus:border-focus"
            />
          </div>
        )}

        <div className="flex gap-3 border-t border-line-soft px-6 py-4">
          <button
            type="button"
            onClick={() => codeOk && onConfirm()}
            disabled={!codeOk}
            className={`flex-1 rounded-xl px-5 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${calm ? "bg-primary text-on-primary hover:bg-primary-hover" : "bg-red-600 text-white hover:bg-red-700"}`}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            autoFocus={!code}
            className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
