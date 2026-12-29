"use client";

// The person who set up this business asks to work on it again. Its owner gives them the code, or confirms here.

import { useCallback, useEffect, useState } from "react";

import { SUPPORT_EVENT } from "@/components/dashboard/shared/supportEvent";

type Info = { installer: { name: string } | null; request: { code: string; untilMs: number } | null; hours: number };

export function SupportRequest() {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/business/installer-support", { cache: "no-store" });
      if (r.ok) setInfo((await r.json()) as Info);
    } catch {
      // the next turn asks again
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 20000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load]);

  async function answer(body: { confirm: true } | { decline: true }) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/business/installer-support", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) setError(data.message ?? "That did not work.");
      else setInfo(data as Info);
      window.dispatchEvent(new Event(SUPPORT_EVENT)); // the Support access page shows it at once
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  if (!info?.request) return null;
  const button = "rounded-lg px-4 py-1.5 text-sm font-bold disabled:opacity-60";
  return (
    <div role="alert" className="flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl bg-surface px-4 py-2.5 text-sm font-normal text-ink" data-testid="support-request">
      <span>
        <b>{info.installer?.name || "Your installer"}</b> asks to work on your business. If you agree, give them the code{" "}
        <b className="rounded bg-soft px-2 py-0.5 text-base tabular-nums tracking-widest" data-testid="support-code">{info.request.code}</b> or press Confirm. They can then make changes for {info.hours} hours.
      </span>
      <span className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void answer({ confirm: true })} className={`${button} bg-primary text-on-primary`} data-testid="support-confirm">Confirm</button>
        <button type="button" disabled={busy} onClick={() => void answer({ decline: true })} className={`${button} border border-line text-ink-2`} data-testid="support-decline">No</button>
      </span>
      {error && <span className="font-semibold text-[#b91c1c]">{error}</span>}
    </div>
  );
}
