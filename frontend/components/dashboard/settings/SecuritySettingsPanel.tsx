"use client";

// Settings → Security: what protects the account (all enforced by the server) and the real list of the last
// sign-ins to this business (GET /api/business/sign-ins, from the server's audit log).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, LockKeyhole, RefreshCw, ShieldCheck, UserX } from "lucide-react";

import { InfoTip } from "../shared/InfoTip";
import { useMe } from "../shared/useMe";

type SignIn = { id: string; at: string; who: string; role: string; ip: string };
const ROLE: Record<string, string> = { admin: "Owner", agent: "Agent", staff: "Team member", installer: "Installer" };

export function SecuritySettingsPanel() {
  const me = useMe();
  const [rows, setRows] = useState<SignIn[] | null>(null);
  const load = useCallback(() => {
    void fetch("/api/business/sign-ins", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { signIns?: SignIn[] } | null) => setRows(d?.signIns ?? []))
      .catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);

  const guards = [
    {
      icon: KeyRound,
      title: "Your password",
      text: "Only you know it. It is saved locked, so not even HotspotPro staff can see it.",
      action: me?.staff ? null : { href: "/dashboards/account", label: "Change" },
    },
    { icon: LockKeyhole, title: "Guessing is blocked", text: "After 10 wrong passwords within 10 minutes, that device must wait before trying again." },
    { icon: UserX, title: "Agents", text: "An agent is logged out at once when you suspend, deactivate or delete them." },
    { icon: ShieldCheck, title: "Team members", text: "Each team member only sees and changes what their role allows." },
  ];

  return (
    <div className="space-y-5" data-testid="security-panel">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {guards.map((g) => (
          <article key={g.title} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <g.icon size={20} className="mt-0.5 shrink-0 text-ink-2" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center justify-between gap-2 text-sm font-bold text-ink">
                {g.title}
                {g.action && (
                  <Link href={g.action.href} className="text-xs font-semibold text-ink-2 underline">
                    {g.action.label}
                  </Link>
                )}
              </p>
              <p className="mt-1 text-xs text-muted">{g.text}</p>
            </div>
          </article>
        ))}
      </div>

      <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="sign-ins">
        <div className="flex items-center gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
            Recent sign-ins
            <InfoTip label="About this list">
              Every sign-in to your business: you, your team and your agents, with the internet address it came from. If you see one you don&apos;t
              recognise, change your password, or suspend that agent.
            </InfoTip>
          </h3>
          <span className="flex-1" />
          <button type="button" onClick={load} aria-label="Refresh" className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink">
            <RefreshCw size={15} />
          </button>
        </div>
        {rows === null ? (
          <p className="py-6 text-center text-sm text-muted">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{me?.staff ? "Only the owner can see sign-ins." : "No sign-ins recorded yet."}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-faint">
                <tr>
                  <th className="py-2 pr-4 font-bold">Who</th>
                  <th className="py-2 pr-4 font-bold">As</th>
                  <th className="py-2 pr-4 font-bold">When</th>
                  <th className="py-2 font-bold">From</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 font-semibold text-ink">{r.who}</td>
                    <td className="py-2.5 pr-4 text-ink-2">{ROLE[r.role] ?? r.role}</td>
                    <td className="py-2.5 pr-4 text-ink-2">
                      {new Date(r.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="py-2.5 font-mono text-xs text-muted">{r.ip || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}
