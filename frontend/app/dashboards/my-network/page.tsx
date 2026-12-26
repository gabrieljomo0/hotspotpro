"use client";

// My Network: for the owner of a business that someone set up and handed over to them.
// They can see how their routers and access points are doing, see the Wi-Fi and router-label
// passwords, reboot a router and look after connected users. Changing settings and the router
// terminal stay with the person who set it up (through Support access).

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, RotateCcw, Router as RouterIcon, Wifi, Users, Radio } from "lucide-react";

import { apLive } from "@/components/dashboard/accesspoints/apLive";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { queueRouterAction } from "@/components/dashboard/context/queueRouterAction";

function Secret({ label, value }: { label: string; value?: string }) {
  const [shown, setShown] = useState(false);
  if (!value) return null;
  return (
    <div>
      <p className="text-[11px] text-faint">{label}</p>
      <p className="flex items-center gap-2 font-mono text-sm font-semibold text-ink">
        {shown ? value : "••••••••"}
        <button type="button" onClick={() => setShown((s) => !s)} className="text-muted hover:text-ink" aria-label={shown ? "Hide" : "Show"}>
          {shown ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </p>
    </div>
  );
}

function online(status: string) {
  return /online/i.test(status);
}

export default function MyNetworkPage() {
  const { routers, accessPoints, showToast, cloudGateways } = useDashboard();
  // Access points can belong to a router or a virtual gateway.
  const devices = [...routers, ...cloudGateways];
  const [rebooting, setRebooting] = useState<string | null>(null);

  async function reboot(ip: string, name: string) {
    if (!(await askConfirm(`Restart ${name}? Customers lose internet for about a minute while it starts again.`, "Restart"))) return;
    setRebooting(ip);
    queueRouterAction(ip, "reboot");
    showToast(`${name} is restarting. It comes back by itself in about a minute.`);
    setTimeout(() => setRebooting(null), 60000);
  }

  return (
    <section className="w-full max-w-5xl">
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">My Network</h2>
      <p className="mb-6 text-sm text-muted md:text-base">
        Your routers and access points. Settings are looked after by the person who set up your business; turn on{" "}
        <Link href="/dashboards/settings/support-access" className="font-semibold text-ink underline">
          Support access
        </Link>{" "}
        when something needs changing.
      </p>

      <div className="space-y-4" data-testid="my-network-routers">
        {routers.length === 0 && <p className="rounded-2xl bg-surface p-6 text-sm text-faint">No routers yet.</p>}
        {routers.map((r) => (
          <article key={r.ip} className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-soft text-ink">
                  <RouterIcon size={18} />
                </span>
                <div>
                  <p className="font-bold text-ink">{r.name}</p>
                  <p className="text-xs text-muted">
                    {[r.hardwareModel, r.routerOSVersion && `RouterOS ${r.routerOSVersion}`].filter(Boolean).join(" · ") || r.ip}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${online(r.status) && !r.disconnected ? "bg-[#dcfce7] text-[#15803d]" : "bg-[#fee2e2] text-[#b91c1c]"}`}
              >
                {r.disconnected ? "Internet off" : r.status || "Unknown"}
              </span>
            </div>

            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-faint">Up for</p>
                <p className="font-semibold text-ink">{r.uptime || "—"}</p>
              </div>
              <div>
                <p className="text-[11px] text-faint">Connected now</p>
                <p className="font-semibold text-ink">{r.liveUsers?.length ?? r.clients ?? 0}</p>
              </div>
              <div>
                <p className="text-[11px] text-faint">CPU / memory</p>
                <p className="font-semibold text-ink">
                  {r.status === "Online" && !r.disconnected ? `${r.cpu ?? 0}% / ${r.memory ?? 0}%` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-faint">Last seen</p>
                <p className="font-semibold text-ink">{r.lastSeen || "—"}</p>
              </div>
            </div>

            <div className="mt-4 grid gap-4 rounded-xl bg-soft-2 p-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-faint">Wi-Fi name</p>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Wifi size={13} /> {r.wifiSsid || "—"}
                </p>
              </div>
              <Secret label="Wi-Fi password" value={r.wifiPassword} />
              <Secret label="Router label: admin password" value={r.labelAdminPassword} />
              <Secret label="Router label: Wi-Fi password" value={r.labelWifiPassword} />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={rebooting === r.ip}
                onClick={() => reboot(r.ip, r.name)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
              >
                <RotateCcw size={13} /> {rebooting === r.ip ? "Restarting…" : "Reboot router"}
              </button>
              <Link href="/dashboards/users" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink-2">
                <Users size={13} /> Connected users
              </Link>
              <Link
                href="/dashboards/configuration/pause-internet"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink-2"
              >
                Pause internet
              </Link>
            </div>
          </article>
        ))}
      </div>

      <h3 className="mb-3 mt-8 text-lg font-bold">Access points</h3>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="my-network-aps">
        {accessPoints.length === 0 ? (
          <p className="p-5 text-sm text-faint">No access points.</p>
        ) : (
          <ul>
            {accessPoints.map((ap) => (
              <li key={ap.id ?? ap.macAddress} className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-5 py-3 first:border-t-0">
                <div className="flex items-center gap-2">
                  <Radio size={15} className="text-muted" />
                  <div>
                    <p className="text-sm font-semibold text-ink">{ap.name}</p>
                    <p className="text-xs text-muted">{[ap.model, ap.ipAddress].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <span className="text-xs font-bold text-ink-2" title={apLive(ap, devices).note}>{(apLive(ap, devices).state === "on" ? "Online" : apLive(ap, devices).state === "off" ? "Offline" : "Not checked")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
