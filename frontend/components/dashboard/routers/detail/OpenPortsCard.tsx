"use client";

// Open a port: take ports off the captive portal (free internet, no login), e.g. to set up an access point
// through its maker's cloud. Tick ports, pick for how long (or a daily schedule), press Open; a small
// pop-up on the page confirms. Close puts them back on the login page. The list is the router's real ports.

import { useEffect, useState } from "react";
import { AlertTriangle, DoorClosed, DoorOpen, Info, X } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { portChoices } from "@/components/dashboard/routers/detail/router-settings/settingsScript";

type OpenPort = NonNullable<RouterInfo["openPorts"]>[number];

const CHOICES = [
  { id: "1h", label: "For 1 hour", ms: 3_600_000 },
  { id: "4h", label: "For 4 hours", ms: 4 * 3_600_000 },
  { id: "24h", label: "For 24 hours", ms: 24 * 3_600_000 },
  { id: "always", label: "Until I close it", ms: 0 },
  { id: "daily", label: "Every day (set hours)", ms: 0 },
] as const;
type Choice = (typeof CHOICES)[number]["id"];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function describe(o: OpenPort, now: number) {
  if (o.schedule) return `Every day ${o.schedule.from}–${o.schedule.to}`;
  if (!o.untilMs) return "Open until closed";
  const m = Math.max(0, Math.round((o.untilMs - now) / 60000));
  return `Open · ${m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`} left`;
}

export function OpenPortsCard({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const [now, setNow] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [choice, setChoice] = useState<Choice>("1h");
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("18:00");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
  }, []);

  const wan = router.wanInterface || "ether1";
  const ports = portChoices(router).filter((p) => p !== wan);
  // Timed ports that ran out drop off the list; scheduled ones stay (they open again at their time).
  const open = (router.openPorts ?? []).filter((o) => o.schedule || !o.untilMs || !now || o.untilMs > now);
  const openOf = (p: string) => open.find((o) => o.port === p);
  const toggle = (p: string) => setTicked((t) => (t.includes(p) ? t.filter((x) => x !== p) : [...t, p]));
  const scheduleBad = choice === "daily" && (!TIME.test(from) || !TIME.test(to) || from === to);

  function openTicked() {
    const option = CHOICES.find((c) => c.id === choice)!;
    // Runs on the Open click, not while drawing.
    // eslint-disable-next-line react-hooks/purity
    const untilMs = option.ms ? Date.now() + option.ms : null;
    const entries: OpenPort[] = ticked.map((port) => (choice === "daily" ? { port, untilMs: null, schedule: { from, to } } : { port, untilMs }));
    updateRouterDetails(router.ip, { openPorts: [...open.filter((o) => !ticked.includes(o.port)), ...entries] });
    showToast(`${ticked.join(", ")} ${choice === "daily" ? `open every day ${from}–${to}` : "open"} from the router's next check-in.`);
    setTicked([]);
    setConfirming(false);
  }

  function closeTicked() {
    const closing = ticked.filter((p) => openOf(p));
    if (!closing.length) return;
    updateRouterDetails(router.ip, { openPorts: open.filter((o) => !closing.includes(o.port)) });
    showToast(`${closing.join(", ")} back on the login page from the router's next check-in.`);
    setTicked([]);
  }

  const tickedOpen = ticked.filter((p) => openOf(p)).length;

  return (
    <section data-testid="open-ports" className="rounded-2xl border border-[#e6e6e6] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#1a1a1a]">
          <DoorOpen size={15} /> Open a port (free internet, no login)
          <button type="button" aria-label="What is this?" data-testid="open-ports-info" onClick={() => setShowHelp((v) => !v)} className="rounded-full p-0.5 text-[#a3a3a3] hover:bg-[#f4f4f4] hover:text-[#525252]">
            <Info size={14} />
          </button>
        </h3>
        {open.length > 0 && <span className="text-xs font-semibold text-[#b45309]">{open.length} open</span>}
      </div>
      {showHelp && (
        <p data-testid="open-ports-help" className="mt-2 rounded-lg bg-[#f7f7f7] p-2.5 text-xs text-[#525252]">
          For setting up an access point through its cloud (Ruijie, Cudy, TP-Link Omada…). While a port is open it is off the captive portal: whatever is plugged in gets
          internet straight away from 192.168.77.x, so the AP can reach its cloud. Close it when you are done and the port goes back to the login page.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {ports.map((p) => {
          const o = openOf(p);
          const on = ticked.includes(p);
          return (
            <label
              key={p}
              data-testid={`port-${p}`}
              title={o ? describe(o, now) : "Hotspot (login page)"}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                o ? "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]" : "border-[#e6e6e6] text-[#1a1a1a]"
              } ${on ? "ring-2 ring-[#1a1a1a]" : ""}`}
            >
              <input type="checkbox" data-testid={`tick-${p}`} checked={on} onChange={() => toggle(p)} className="h-3.5 w-3.5 accent-[#1a1a1a]" />
              {p}
              {o && <span className="font-normal">· {describe(o, now)}</span>}
            </label>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select data-testid="open-port-duration" value={choice} onChange={(e) => setChoice(e.target.value as Choice)} className="rounded-lg border border-[#d4d4d4] px-2 py-1.5 text-xs">
          {CHOICES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        {choice === "daily" && (
          <span className="inline-flex items-center gap-1 text-xs text-[#525252]">
            <input type="time" data-testid="open-from" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-[#d4d4d4] px-1.5 py-1 text-xs" />
            to
            <input type="time" data-testid="open-to" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-[#d4d4d4] px-1.5 py-1 text-xs" />
            <span className="text-[#a3a3a3]">(Ghana time)</span>
          </span>
        )}
        <button
          type="button"
          data-testid="open-ticked"
          disabled={ticked.length === 0 || scheduleBad}
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-1 rounded-lg bg-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
        >
          <DoorOpen size={13} /> Open
        </button>
        <button
          type="button"
          data-testid="close-ticked"
          disabled={tickedOpen === 0}
          onClick={closeTicked}
          className="inline-flex items-center gap-1 rounded-lg border border-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-[#1a1a1a] disabled:opacity-40"
        >
          <DoorClosed size={13} /> Close
        </button>
        {ticked.length > 0 && (
          <button type="button" onClick={() => setTicked([])} className="text-xs font-semibold text-[#737373] hover:underline">
            Clear
          </button>
        )}
      </div>
      <p className="mt-2 text-[11px] text-[#a3a3a3]">Tick ports, then Open or Close. The internet port ({wan}) is not listed. Changes reach the router on its next check-in.</p>

      {confirming && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div data-testid="open-ports-confirm" className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-bold text-[#1a1a1a]">
                <AlertTriangle size={16} className="text-[#b45309]" /> Open {ticked.join(", ")}?
              </p>
              <button type="button" aria-label="Close" onClick={() => setConfirming(false)} className="rounded p-1 text-[#a3a3a3] hover:bg-[#f4f4f4]">
                <X size={14} />
              </button>
            </div>
            <p className="mt-2 text-xs text-[#525252]">
              {choice === "daily" ? `Every day from ${from} to ${to} (Ghana time)` : CHOICES.find((c) => c.id === choice)!.label}, everything plugged into{" "}
              {ticked.length > 1 ? "these ports" : "this port"} gets internet without a voucher, including customers on an access point there.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" data-testid="open-ports-cancel" onClick={() => setConfirming(false)} className="rounded-lg border border-[#d4d4d4] px-3 py-1.5 text-xs font-semibold text-[#525252]">
                Cancel
              </button>
              <button type="button" data-testid="open-ports-yes" onClick={openTicked} className="rounded-lg bg-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-white">
                Open
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
