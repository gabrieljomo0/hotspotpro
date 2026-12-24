"use client";

// The pop-up that shows a router action while it runs: a circular
// percentage loader, then the result. Mounted once for the whole admin
// dashboard — any menu can start a task with startRouterTask().
// On success the popup shows the message briefly, then closes by itself (no Done click).

import { useEffect } from "react";
import { Clock3, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { openReprovisionScript } from "@/components/dashboard/shared/editEvents";
import { ROUTER_TASKS } from "./routerTasks";

export function RouterTaskHost() {
  const { routerTask, confirmRouterTask, closeRouterTask, showToast } = useDashboard();

  useEffect(() => {
    if (!routerTask || routerTask.status !== "done") return;
    const def = ROUTER_TASKS[routerTask.kind];
    showToast(`${routerTask.name} ${def.success}`);
    const timer = window.setTimeout(() => closeRouterTask(), 2200);
    return () => window.clearTimeout(timer);
  }, [routerTask, closeRouterTask, showToast]);

  if (!routerTask) return null;

  const def = ROUTER_TASKS[routerTask.kind];
  const { status, doneCount, error, name, kind, ip } = routerTask;
  const total = def.steps.length;
  const percent = Math.round((doneCount / total) * 100);
  const waitingCheckIn = status === "running" && !!routerTask.jobId && doneCount < total - 1;
  const showPaste =
    status === "failed" && (kind === "full-provision" || kind === "update-script");

  return (
    <div
      data-testid="router-task"
      data-status={status}
      data-kind={routerTask.kind}
      role="dialog"
      aria-modal="true"
      aria-label={def.title}
      className="fixed inset-0 z-[700] flex items-center justify-center bg-black/50 p-4 print:hidden"
    >
      <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 data-testid="router-task-title" className="text-lg font-bold text-ink">{def.title}</h3>
            <p className="text-xs text-muted">{name}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            data-testid="router-task-close"
            onClick={closeRouterTask}
            className="rounded-lg p-1.5 text-muted hover:bg-soft"
          >
            <X size={18} />
          </button>
        </div>

        {status === "confirm" ? (
          <>
            <p className="mb-5 text-sm text-ink-2">{def.confirm}</p>
            <div className="flex gap-3">
              <button
                type="button"
                data-testid="router-task-start"
                onClick={confirmRouterTask}
                className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
              >
                Start
              </button>
              <button
                type="button"
                data-testid="router-task-cancel"
                onClick={closeRouterTask}
                className="rounded-xl bg-soft px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-line"
              >
                Cancel
              </button>
            </div>
          </>
        ) : status === "queued" || status === "late" ? (
          <>
            <div data-testid="router-task-queued" className="mb-5 flex items-start gap-3 rounded-lg bg-soft p-4 text-sm text-ink">
              <Clock3 size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">{status === "late" ? `${name} is taking longer than usual.` : `Saved. It runs when ${name} comes back online.`}</p>
                <p className="mt-1 text-xs text-muted">
                  {status === "late"
                    ? "The router is in contact but has not confirmed yet. You can close this; a message shows when it is done."
                    : "The router is not in contact right now. This waits for up to 24 hours and runs by itself when the router connects. Leave this open to watch it."}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="router-task-done"
              onClick={closeRouterTask}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              OK
            </button>
          </>
        ) : (
          <>
            <div className="mb-4 flex flex-col items-center text-center">
              <div className="relative h-32 w-32">
                <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
                  <circle cx="64" cy="64" r="54" fill="none" stroke="#e6e6e6" strokeWidth="10" />
                  <circle
                    data-testid="router-task-ring"
                    cx="64"
                    cy="64"
                    r="54"
                    fill="none"
                    stroke="#1a1a1a"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 54}
                    strokeDashoffset={2 * Math.PI * 54 * (1 - percent / 100)}
                    style={{ transition: "stroke-dashoffset 600ms ease" }}
                  />
                </svg>
                <span data-testid="router-task-percent" className="absolute inset-0 flex items-center justify-center text-2xl font-black text-ink">
                  {percent}%
                </span>
              </div>
              <p data-testid="router-task-status" className="mt-3 text-sm font-semibold text-ink-2">
                {status === "running" &&
                  (waitingCheckIn
                    ? "Waiting for the router to check in…"
                    : routerTask.jobId
                      ? "Router is applying the setup…"
                      : "Sending to the router…")}
                {status === "done" && "Setup completed"}
                {status === "failed" && "Stopped"}
              </p>
              {status === "running" && doneCount > 0 && doneCount <= total && (
                <p className="mt-1 text-xs text-muted">{def.steps[Math.min(doneCount, total) - 1]}</p>
              )}
            </div>

            {status === "running" && (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  data-testid="router-task-close-running"
                  onClick={closeRouterTask}
                  className="rounded-xl bg-soft px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-line"
                >
                  Close
                </button>
                {routerTask.jobId && (
                  <p className="text-xs text-faint">This can take one to two minutes. If you close it, a message shows when it is done.</p>
                )}
              </div>
            )}

            {status === "done" && (
              <div data-testid="router-task-result" className="mb-4 rounded-lg bg-soft p-3 text-sm text-ink">
                <strong>{name}</strong> {def.success}
                <p className="mt-2 text-xs text-muted">Closing automatically…</p>
              </div>
            )}
            {status === "failed" && (
              <div data-testid="router-task-error" className="mb-4 rounded-lg bg-tint p-3 text-sm font-semibold text-ink">
                {error}
              </div>
            )}

            {status === "failed" && (
              <div className="flex flex-wrap gap-3">
                {showPaste && (
                  <button
                    type="button"
                    data-testid="router-task-paste"
                    onClick={() => {
                      closeRouterTask();
                      openReprovisionScript(ip, "paste");
                    }}
                    className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
                  >
                    Paste script
                  </button>
                )}
                {!showPaste && (
                  <button
                    type="button"
                    data-testid="router-task-retry"
                    onClick={confirmRouterTask}
                    className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
                  >
                    Try again
                  </button>
                )}
                <button
                  type="button"
                  data-testid="router-task-done"
                  onClick={closeRouterTask}
                  className="rounded-xl bg-soft px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-line"
                >
                  Close
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
