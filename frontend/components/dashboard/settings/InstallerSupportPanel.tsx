"use client";

// The owner's switch for their installer's help access. Off by default: the installer who
// built this business cannot open it. The owner can let them in for an hour, a day, or until
// turned off, either to look only or to make changes, and close it again at any time.
// Even with access open, an installer can never see or change the owner's password and account,
// payments and payment settings, staff accounts, or this switch.

import { useEffect, useState } from "react";
import { Lock, Unlock, Wrench } from "lucide-react";

type Info = {
  installer: { name: string; phone: string; email: string } | null;
  support: { mode: "view" | "edit"; untilMs: number | null; grantedAt: string } | null;
  requestedAt: string | null;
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
    fetch("/api/business/installer-support", { cache: "no-store" })
      .then(async (r) => (r.ok ? setInfo(await r.json()) : setError((await r.json().catch(() => ({}))).message ?? "Only the owner can see this.")))
      .catch(() => setError("Could not reach the server."));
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

  const card = "rounded-2xl border border-[#e6e6e6] bg-white p-6";
  if (error && !info) return <div className={card}><p className="text-sm text-[#737373]">{error}</p></div>;
  if (!info) return <div className={card}><p className="text-sm text-[#a3a3a3]">Loading…</p></div>;
  if (!info.installer) {
    return (
      <div className={card} data-testid="installer-support">
        <h3 className="flex items-center gap-2 text-lg font-bold"><Wrench size={18} /> Installer support</h3>
        <p className="mt-2 text-sm text-[#737373]">No installer is linked to this business. Nobody else can open your dashboard.</p>
      </div>
    );
  }

  const open = info.support; // the server only returns access that is still open
  const pill = (active: boolean) =>
    `rounded-xl border-2 px-3 py-2 text-sm font-semibold transition ${active ? "border-[#1a1a1a] bg-[#f4f4f4] text-[#1a1a1a]" : "border-[#e6e6e6] text-[#525252] hover:border-[#a3a3a3]"}`;

  return (
    <div className={`${card} space-y-5`} data-testid="installer-support">
      <div>
        <h3 className="flex items-center gap-2 text-lg font-bold"><Wrench size={18} /> Installer support</h3>
        <p className="mt-1 text-sm text-[#737373]">
          Your installer <strong className="text-[#1a1a1a]">{info.installer.name || "(no name)"}</strong>
          {info.installer.phone ? ` · ${info.installer.phone}` : ""} set up this business. They can only open your dashboard while you allow it here.
        </p>
      </div>

      {info.requestedAt && !open && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800" data-testid="support-requested">
          Your installer asked for help access on {new Date(info.requestedAt).toLocaleString()}.
        </p>
      )}

      {open ? (
        <div className="rounded-xl border-2 border-[#16a34a] bg-[#f0fdf4] p-4" data-testid="support-open">
          <p className="flex items-center gap-2 font-bold text-[#15803d]"><Unlock size={16} /> Access is open</p>
          <p className="mt-1 text-sm text-[#525252]">
            {open.mode === "view" ? "View only: they can look but not change anything." : "They can make changes."}{" "}
            {open.untilMs ? `Closes by itself at ${new Date(open.untilMs).toLocaleString()}.` : "Stays open until you turn it off."}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => save({ off: true })}
            className="mt-3 rounded-xl bg-[#1a1a1a] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            data-testid="support-off"
          >
            Turn off now
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-sm font-bold text-[#1a1a1a]"><Lock size={15} /> Access is off</p>
          <div>
            <p className="mb-2 text-xs font-semibold text-[#737373]">What may they do?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={pill(mode === "view")} onClick={() => setMode("view")} data-testid="support-mode-view">View only</button>
              <button type="button" className={pill(mode === "edit")} onClick={() => setMode("edit")} data-testid="support-mode-edit">Can make changes</button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-[#737373]">For how long?</p>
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
            className="rounded-xl bg-[#1a1a1a] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            data-testid="support-on"
          >
            Allow access
          </button>
        </div>
      )}

      <p className="text-xs text-[#a3a3a3]">
        Even with access open, your installer can never see or change your password and account, your payments and payment settings, your staff accounts, or this switch. What they do is written to your activity log.
      </p>
      {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
    </div>
  );
}
