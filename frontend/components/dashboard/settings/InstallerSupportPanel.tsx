"use client";

// The owner's switch for their installer's help access. Off by default: the installer who
// built this business cannot open it. The owner can let them in for an hour, a day, or until
// turned off, either to look only or to make changes, and close it again at any time.
// Even with access open, an installer can never see or change the owner's password and account,
// payments and payment settings, staff accounts, or this switch.

import { dateTimeText } from "@/lib/dates";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, Unlock, Wrench } from "lucide-react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { SUPPORT_EVENT } from "@/components/dashboard/shared/supportEvent";

type Info = {
  installer: { name: string; phone: string; email: string } | null;
  support: { mode: "view" | "edit"; untilMs: number | null; grantedAt: string } | null;
};

const DURATIONS: Array<{ key: string; label: string; hours: number | null }> = [
  { key: "1", label: "1 hour", hours: 1 },
  { key: "24", label: "24 hours", hours: 24 },
  { key: "off", label: "Until I turn it off", hours: null },
];

export function InstallerSupportPanel() {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [duration, setDuration] = useState("1");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () =>
      fetch("/api/business/installer-support", { cache: "no-store" })
        .then(async (r) => (r.ok ? setInfo(await r.json()) : setError((await r.json().catch(() => ({}))).message ?? "Only the owner can see this.")))
        .catch(() => setError("Could not reach the server."));
    void load();
    // Answered in the strip at the top.
    window.addEventListener(SUPPORT_EVENT, load);
    return () => window.removeEventListener(SUPPORT_EVENT, load);
  }, []);

  async function save(body: object) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/business/installer-support", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) setError(data.message ?? "Could not save.");
      else setInfo(data);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function end() {
    const name = info?.installer?.name || "your installer";
    if (!(await askConfirm(`Stop working with ${name}? They can no longer open your business or ask to. Your business stays as it is, and HotspotPro helps you with your routers. Only HotspotPro can connect them again.`, "Stop working with them"))) return;
    await save({ end: true });
  }

  const card = "rounded-2xl border border-line bg-surface p-6";
  if (error && !info) return <div className={card}><p className="text-sm text-muted">{error}</p></div>;
  if (!info) return <div className={card}><p className="text-sm text-faint">Loading…</p></div>;
  if (!info.installer) {
    return (
      <div className={card} data-testid="installer-support">
        <h3 className="flex items-center gap-2 text-lg font-bold"><Wrench size={18} /> Support access</h3>
        <p className="mt-2 text-sm text-muted">No installer is connected to this business, so none can open your dashboard. For help with your routers, <Link href="/dashboards/support" className="font-semibold text-ink underline">contact HotspotPro</Link>.</p>
      </div>
    );
  }

  const open = info.support; // the server only returns access that is still open
  const pill = (active: boolean) =>
    `rounded-xl border-2 px-3 py-2 text-sm font-semibold transition ${active ? "border-focus bg-soft text-ink" : "border-line text-ink-2 hover:border-line-strong"}`;

  return (
    <div className={`${card} space-y-5`} data-testid="installer-support">
      <div>
        <h3 className="flex items-center gap-2 text-lg font-bold"><Wrench size={18} /> Support access</h3>
        <p className="mt-1 text-sm text-muted">
          <strong className="text-ink">{info.installer.name || "(no name)"}</strong>
          {info.installer.phone ? ` · ${info.installer.phone}` : ""} set up this business and looks after its routers. They can only open your dashboard while you allow it here.
        </p>
      </div>

      {open ? (
        <div className="rounded-xl border-2 border-[#16a34a] bg-[#f0fdf4] p-4" data-testid="support-open">
          <p className="flex items-center gap-2 font-bold text-[#15803d]"><Unlock size={16} /> Access is open</p>
          <p className="mt-1 text-sm text-ink-2">
            {open.mode === "view" ? "View only: they can look but not change anything." : "They can make changes."}{" "}
            {open.untilMs ? `Closes by itself at ${dateTimeText(open.untilMs)}.` : "Stays open until you turn it off."}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => save({ off: true })}
            className="mt-3 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-60"
            data-testid="support-off"
          >
            Turn off now
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-sm font-bold text-ink"><Lock size={15} /> Access is off</p>
          <div>
            <p className="mb-2 text-xs font-semibold text-muted">What may they do?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={pill(mode === "view")} onClick={() => setMode("view")} data-testid="support-mode-view">View only</button>
              <button type="button" className={pill(mode === "edit")} onClick={() => setMode("edit")} data-testid="support-mode-edit">Can make changes</button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-muted">For how long?</p>
            <div className="flex flex-wrap gap-2">
              {DURATIONS.map((d) => (
                <button key={d.key} type="button" className={pill(duration === d.key)} onClick={() => setDuration(d.key)}>
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => save({ mode, hours: DURATIONS.find((d) => d.key === duration)?.hours ?? 1 })}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-60"
            data-testid="support-on"
          >
            Allow access
          </button>
        </div>
      )}

      <p className="text-xs text-faint">
        Even with access open, they can never see or change your password and account, your payments and payment settings, your staff accounts, or this switch. What they do is written to your activity log.
      </p>
      <p className="text-sm text-ink-2">
        A problem with your installer, or they do not answer? <Link href="/dashboards/support" className="font-semibold text-ink underline" data-testid="contact-hotspotpro">Contact HotspotPro</Link>: we can set up your routers for you.
      </p>
      <button type="button" disabled={busy} onClick={() => void end()} className="rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2 disabled:opacity-60" data-testid="support-end">Stop working with this installer</button>
      {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
    </div>
  );
}
