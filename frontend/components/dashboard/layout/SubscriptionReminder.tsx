"use client";

// A bar at the top of the dashboard about the HotspotPro subscription:
//   - from 7 days before it ends: a reminder to renew (can be hidden for the day)
//   - after it ends (grace period): how many days are left before customers lose internet
//   - after the grace period: the Wi-Fi is deactivated until it is renewed
// On the flat fee each router has its own date, so the bar names the routers it is about.
// Nothing shows while the platform is free or more than 7 days are left.

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, CalendarClock, X } from "lucide-react";

import { formatAccessDate, useAccess } from "../shared/useAccess";

const HIDE_KEY = "hotspotpro:renew-reminder-hidden";
const today = () => new Date().toISOString().slice(0, 10);

export function SubscriptionReminder() {
  const access = useAccess();
  const [hidden, setHidden] = useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(HIDE_KEY) === today();
    } catch {
      return false;
    }
  });
  if (!access || access.mode === "free" || access.noRouters) return null;

  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  const names = (list: { name: string }[]) => list.map((r) => r.name).join(", ");
  const off = access.routers?.filter((r) => r.locked) ?? [];
  const late = access.routers?.filter((r) => r.mode === "grace").sort((a, b) => a.graceEndsMs - b.graceEndsMs) ?? [];
  let tone: "warn" | "danger";
  let text: string;
  if (!access.locked && off.length > 0) {
    tone = "danger";
    text = `Not paid, so switched off: ${names(off)}. Customers cannot log in there until you pay. Your other routers keep working.${late.length ? ` Also due: ${names(late)}, before ${formatAccessDate(late[0].graceEndsMs)}.` : ""}`;
  } else if (late.length > 0) {
    tone = "danger";
    text = `Payment is due for ${names(late)}. Pay before ${formatAccessDate(late[0].graceEndsMs)} or customers there will lose internet.`;
  } else if (access.locked) {
    tone = "danger";
    text = "Your HotspotPro payment is overdue. Your Wi-Fi is deactivated: customers cannot connect or buy vouchers until you pay.";
  } else if (access.mode === "grace") {
    tone = "danger";
    text = `Your HotspotPro payment was due on ${formatAccessDate(access.untilMs)}. Pay within ${days(access.graceDaysLeft ?? 0)} or your customers will lose internet on ${formatAccessDate(access.graceEndsMs)}.`;
  } else if (access.daysLeft <= 7 && access.billPlan === "percent") {
    // A share of sales is billed after the month, so only the end of the free trial is worth a reminder.
    if (hidden || access.mode !== "trial") return null;
    tone = "warn";
    text = `Your free trial ends in ${days(access.daysLeft)} (${formatAccessDate(access.untilMs)}). From then you pay a share of what you sell, after each 30 days.`;
  } else if (access.daysLeft <= 7) {
    if (hidden) return null;
    tone = "warn";
    text = `Your ${access.mode === "trial" ? "free trial" : "subscription"} ends in ${days(access.daysLeft)} (${formatAccessDate(access.untilMs)}). Renew before then to keep your Wi-Fi running.`;
  } else {
    return null;
  }

  const Icon = tone === "danger" ? AlertTriangle : CalendarClock;
  return (
    <div
      data-testid="subscription-reminder"
      data-tone={tone}
      className={`mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm print:hidden ${
        tone === "danger" ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"
      }`}
    >
      <Icon size={18} className="shrink-0" />
      <p className="min-w-0 flex-1 font-medium">{text}</p>
      <Link
        href="/dashboards/payments/subscription"
        className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold text-white ${tone === "danger" ? "bg-red-600 hover:bg-red-700" : "bg-amber-600 hover:bg-amber-700"}`}
      >
        Renew now
      </Link>
      {tone === "warn" && (
        <button
          type="button"
          aria-label="Hide until tomorrow"
          onClick={() => {
            setHidden(true);
            try {
              window.localStorage.setItem(HIDE_KEY, today());
            } catch {
              /* private mode */
            }
          }}
          className="shrink-0 rounded-lg p-1 hover:bg-black/5"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
