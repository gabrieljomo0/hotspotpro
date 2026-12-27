"use client";

// Opens the device's own settings page in a new tab, through the router's secure connection. Getting there can take
// up to a minute the first time, so it says what it is doing; a browser that blocks the new tab gets a link instead.

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

type Answer = { state?: "opening" | "ready" | "failed"; step?: string; url?: string; message?: string };
const BUTTON = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-70";

export function DevicePageButton({ routerIp, mac }: { routerIp: string; mac: string }) {
  const [step, setStep] = useState("");
  const [link, setLink] = useState("");
  const [why, setWhy] = useState("");
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);

  async function open() {
    setWhy(""); setLink(""); setStep("Connecting to the router…");
    const until = Date.now() + 3 * 60_000;
    let misses = 0;
    while (!gone.current && Date.now() < until) {
      let a: Answer | null = null;
      try {
        const res = await fetch(`/api/routers/device-page?ip=${encodeURIComponent(routerIp)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mac }) });
        a = (await res.json()) as Answer;
        if (!res.ok) a = { state: "failed", message: a.message };
      } catch { misses += 1; if (misses > 3) a = { state: "failed", message: "No connection to HotspotPro. Try again." }; }
      if (gone.current) return;
      if (a?.state === "ready" && a.url) {
        setStep("");
        const tab = window.open(a.url, "_blank");
        if (tab) tab.opener = null;
        else setLink(a.url);
        return;
      }
      if (a?.state === "failed") { setStep(""); setWhy(a.message || "It could not be opened. Try again."); return; }
      if (a?.step) setStep(a.step);
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (!gone.current) { setStep(""); setWhy("It took too long. Try again."); }
  }

  return (
    <>
      <span className="inline-flex items-center gap-1">
        {link ? (
          <a href={link} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(() => setLink(""), 300)} data-testid="device-page-link" className={BUTTON}><ExternalLink size={15} /> It is ready: open it</a>
        ) : (
          <button type="button" onClick={() => void open()} disabled={!!step} data-testid="device-page-open" className={BUTTON}>
            {step ? <Loader2 size={15} className="animate-spin" /> : <ExternalLink size={15} />} {step || "Open device page"}
          </button>
        )}
        <InfoTip label="How it works" align="right">Opens this device&apos;s own settings page from anywhere, through the router&apos;s secure connection. The router must be online with remote access on. The device still asks for its own password, and the page closes by itself after half an hour without use.</InfoTip>
      </span>
      {why && <p role="alert" data-testid="device-page-why" className="order-last basis-full text-right text-sm font-semibold text-red-600">{why}</p>}
    </>
  );
}
