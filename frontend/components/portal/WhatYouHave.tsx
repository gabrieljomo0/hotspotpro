"use client";

// On the login page of a phone that already signed in with a voucher: what is left on it, and the way to the page with
// the total. A new voucher bought or typed here goes on top of it.

import { useContext, useEffect, useState } from "react";

import { dataText } from "@/lib/dataSize";
import { portalText } from "@/lib/portalText";
import { PortalBrandingContext } from "./PortalHeader";

/** The voucher this phone signed in with, kept by the "You're connected" page. */
export function ownCode(): string {
  try { return window.sessionStorage.getItem("hp-status-code") ?? ""; } catch { return ""; }
}

function span(seconds: number) {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  return [d && `${d} d`, h && `${h} h`, (m || (!d && !h)) && `${Math.max(1, m)} min`].filter(Boolean).slice(0, 2).join(" ");
}

export function WhatYouHave({ token }: { token: string }) {
  const { language } = useContext(PortalBrandingContext);
  const [left, setLeft] = useState("");
  useEffect(() => {
    const code = ownCode();
    if (!code) return;
    let gone = false;
    fetch("/api/portal/voucher-status", { method: "POST", headers: { "Content-Type": "application/json", "x-hsp-rt": token }, body: JSON.stringify({ username: code }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((st: { finished?: boolean; activatedAtMs?: number | null; secondsLeft?: number | null; bytesLeft?: number | null } | null) => {
        if (gone || !st || st.finished || !st.activatedAtMs) return;
        setLeft([typeof st.secondsLeft === "number" ? span(st.secondsLeft) : "", typeof st.bytesLeft === "number" ? dataText(st.bytesLeft) : ""].filter(Boolean).join(" · "));
      })
      .catch(() => undefined);
    return () => { gone = true; };
  }, [token]);
  if (!left) return null;
  return (
    <a href={`/portal/status?rt=${encodeURIComponent(token)}`} data-testid="what-you-have" className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
      <span className="min-w-0">
        <b className="block text-base text-ink">{left} {portalText(language, "lowLeft")}</b>
        <span className="block text-xs text-muted">{portalText(language, "addsUp")}</span>
      </span>
      <span className="shrink-0 text-sm font-bold text-link underline underline-offset-4">{portalText(language, "seeTotal")}</span>
    </a>
  );
}
