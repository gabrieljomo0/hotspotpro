"use client";

// Draws the pop-up for askConfirm(). Mounted once in the root layout.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { ConfirmDialog } from "./ConfirmDialog";
import { CONFIRM_EVENT, setHostMounted, type ConfirmRequest } from "./askConfirm";

export function ConfirmHost() {
  const [ticked, setTicked] = useState(false);
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    setHostMounted(true);
    function onAsk(event: Event) {
      setTicked((event as CustomEvent<ConfirmRequest>).detail.tick?.on === true);
      setRequest((current) => {
        current?.resolve(false);
        return (event as CustomEvent<ConfirmRequest>).detail;
      });
    }
    window.addEventListener(CONFIRM_EVENT, onAsk);
    return () => {
      window.removeEventListener(CONFIRM_EVENT, onAsk);
      setHostMounted(false);
    };
  }, []);

  if (!request) return null;

  // "Reset Ama's PIN? A new PIN will be issued." -> title + one point.
  const cut = request.message.search(/\?\s/);
  const title = cut >= 0 ? request.message.slice(0, cut + 1) : request.message;
  const rest = cut >= 0 ? request.message.slice(cut + 1).trim() : "";

  function answer(ok: boolean) {
    request?.resolve(ok, ticked);
    setRequest(null);
  }

  // Inside the themed page, so it is dark on a dark page.
  return createPortal(
    <div data-testid="confirm-host" className="contents">
      <ConfirmDialog
        key={`${request.message}-${request.code ?? ""}`}
        open
        title={title}
        points={rest.split("\n").filter((line) => line.trim())}
        confirmLabel={request.confirmLabel ?? "Yes, continue"}
        code={request.code}
        calm={request.calm}
        extra={request.tick && (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
            <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} data-testid="confirm-tick" className="h-5 w-5 accent-focus" />
            {request.tick.label}
          </label>
        )}
        onConfirm={() => answer(true)}
        onCancel={() => answer(false)}
      />
    </div>,
    document.getElementById("dashboard-root") ?? document.body,
  );
}
