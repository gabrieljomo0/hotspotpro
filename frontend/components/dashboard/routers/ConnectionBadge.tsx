"use client";

// A small red / green tag beside a router's name in the lists:
//   red   "Lost internet"  — the router stopped contacting HotspotPro (lost its internet or power)
//   red   "Disconnected"   — you disconnected it (its internet is cut)
//   green "Back online"    — reconnected, or recovered from losing contact, in the last 10 minutes
import { dateTimeText } from "@/lib/dates";
import { connectionIndicator, type ControlInfo } from "./routerConnection";

/** "Online since 24 Dec 2026, 07:11" once it came back, "Offline since …" from its last contact. */
export function RouterSince({ online, control }: { online: boolean; control?: ControlInfo }) {
  const at = online ? control?.outage?.to : control?.lostSignal ? control.lastCheckInAt : null;
  if (!at) return null;
  return (
    <span data-testid="router-since" className="block truncate text-xs text-muted">
      {online ? "Online" : "Offline"} since {dateTimeText(at)}
    </span>
  );
}

export function ConnectionBadge({
  router,
  control,
  hideLost = false,
}: {
  router: { disconnected?: boolean; disconnectedAt?: string; reconnectedAt?: string };
  control?: ControlInfo;
  /** Skip the "Offline" tag where the row already shows its status. */
  hideLost?: boolean;
}) {
  const indicator = connectionIndicator(router, control, Date.now());
  if (!indicator || (hideLost && indicator.kind === "lost")) return null;
  const red = indicator.kind !== "back";
  const label = indicator.kind === "lost" ? "Offline" : indicator.kind === "disconnected" ? "Disconnected" : "Back online";
  return (
    <span
      data-testid="router-connection-badge"
      data-kind={indicator.kind}
      className={`ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${red ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${red ? "bg-red-600" : "bg-emerald-600"}`} />
      {label}
    </span>
  );
}
