"use client";

// Configuration → PPPoE. Where PPPoE is set up: which routers run a PPPoE
// server (and on what network), which packages are sold over PPPoE, and
// whether customers can register themselves. Subscribers live under
// Active Users → PPPoE Users.

import Link from "next/link";
import { useState } from "react";
import { Check, Package as PackageIcon, Router as RouterIcon, UserPlus } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { packageLimitText } from "@/components/dashboard/packages/duration";

const NETWORK_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;

function validNetwork(value: string) {
  const m = NETWORK_PATTERN.exec(value.trim());
  if (!m) return false;
  const octets = m.slice(1, 5).map(Number);
  const bits = Number(m[5]);
  return octets.every((o) => o <= 255) && bits >= 8 && bits <= 30;
}

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-line-strong"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export default function PppoeConfigurationPage() {
  const { routers, packages, hotspotPolicySettings, updateHotspotPolicySettings, updateRouterDetails } = useDashboard();
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const pppoeRouters = routers.filter((router) => router.pppoeEnabled);
  const pppoePackages = packages.filter((pkg) => pkg.pppoeEnabled);
  const activePackages = pppoePackages.filter((pkg) => pkg.status === "Active");
  const selfReg = hotspotPolicySettings.pppoeSelfRegistrationEnabled;

  function networkOf(ip: string, saved: string) {
    return drafts[ip] ?? saved;
  }

  const summary = [
    { label: "Routers on", value: `${pppoeRouters.length}/${routers.length}`, on: pppoeRouters.length > 0 },
    { label: "Packages", value: `${activePackages.length}`, on: activePackages.length > 0 },
    { label: "Self sign-up", value: selfReg ? "On" : "Off", on: selfReg },
  ];

  return (
    <section className="w-full">
      <BackLink />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          PPPoE
          <InfoTip label="About PPPoE">
            Wired internet (fiber / DSL / cable) for monthly subscribers. Customers dial in with a username and password instead of
            the Wi-Fi login page. Turn it on for a router, choose the packages sold over it, and decide if customers can sign up
            online. Subscribers are listed under Active Users → PPPoE Users.
          </InfoTip>
        </h1>
        <div className="ml-auto flex flex-wrap gap-2" data-testid="pppoe-summary">
          {summary.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs">
              <span className={`h-2 w-2 rounded-full ${item.on ? "bg-emerald-500" : "bg-line-strong"}`} />
              <span className="text-muted">{item.label}</span>
              <b className="tabular-nums text-ink">{item.value}</b>
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Routers */}
        <article className="rounded-2xl border border-line bg-surface" data-testid="pppoe-routers">
          <header className="flex items-center gap-2 border-b border-line px-4 py-3">
            <RouterIcon size={16} className="text-ink-2" />
            <h2 className="text-sm font-bold text-ink">Routers</h2>
            <InfoTip label="About PPPoE routers">
              Switch PPPoE on for each router that should serve wired subscribers, then set the address range they get (like
              192.168.91.0/24). The router picks up a change the next time its setup script runs: open the router and use Update
              Script in its actions menu.
            </InfoTip>
          </header>
          {routers.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">
              No routers yet.{" "}
              <Link href="/dashboards/configuration/routers/create" className="font-semibold text-ink underline">
                Add a router
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {routers.map((router) => {
                const draft = networkOf(router.ip, router.pppoeNetwork);
                const dirty = draft !== router.pppoeNetwork;
                const valid = validNetwork(draft);
                return (
                  <li key={router.ip} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="pppoe-router">
                    <Switch
                      on={router.pppoeEnabled}
                      label={`PPPoE on ${router.name}`}
                      onClick={() => updateRouterDetails(router.ip, { pppoeEnabled: !router.pppoeEnabled })}
                    />
                    <div className="min-w-0 flex-1">
                      <Link href={`/dashboards/configuration/routers/${router.ip}`} className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink hover:underline">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${router.status === "Online" ? "bg-emerald-500" : "bg-slate-400"}`} title={router.status} />
                        <span className="truncate">{router.name.split(" (")[0]}</span>
                      </Link>
                      <p className="font-mono text-[11px] text-faint">{router.ip}</p>
                    </div>
                    {router.pppoeEnabled ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          value={draft}
                          onChange={(event) => setDrafts((current) => ({ ...current, [router.ip]: event.target.value }))}
                          aria-label={`PPPoE network for ${router.name}`}
                          title={dirty && !valid ? "Use a network like 192.168.91.0/24" : "Addresses PPPoE subscribers get"}
                          className={`h-8 w-40 rounded-lg border px-2.5 font-mono text-xs outline-none focus:border-focus ${
                            dirty && !valid ? "border-red-400" : "border-line-strong"
                          }`}
                        />
                        {dirty && (
                          <button
                            type="button"
                            disabled={!valid}
                            onClick={() => {
                              updateRouterDetails(router.ip, { pppoeNetwork: draft.trim() });
                              setDrafts((current) => {
                                const next = { ...current };
                                delete next[router.ip];
                                return next;
                              });
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                          >
                            <Check size={13} /> Save
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-faint">Off</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <div className="flex flex-col gap-5">
          {/* Packages */}
          <article className="rounded-2xl border border-line bg-surface" data-testid="pppoe-packages">
            <header className="flex items-center gap-2 border-b border-line px-4 py-3">
              <PackageIcon size={16} className="text-ink-2" />
              <h2 className="text-sm font-bold text-ink">Packages</h2>
              <InfoTip label="About PPPoE packages">
                Packages with PPPoE switched on. To add one, create or edit a package and turn on PPPoE under Advanced features.
              </InfoTip>
              <Link href="/dashboards/packages" className="ml-auto text-xs font-semibold text-ink-2 hover:underline">
                Manage
              </Link>
            </header>
            {pppoePackages.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">No PPPoE packages yet.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {pppoePackages.map((pkg) => (
                  <li key={pkg.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{pkg.name}</p>
                      <p className="text-[11px] text-muted">
                        {pkg.downloadMbps}/{pkg.uploadMbps} Mbps · {packageLimitText(pkg)}
                      </p>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-ink">{localizeAmountString(pkg.price)}</span>
                    {pkg.status !== "Active" && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{pkg.status}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </article>

          {/* Self-registration */}
          <article className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3" data-testid="pppoe-self-registration">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-soft text-ink-2">
              <UserPlus size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                Online sign-up
                <InfoTip label="About online sign-up">
                  New customers can ask for PPPoE service on your website. You review each request and activate it yourself. The
                  page is /pppoe/register on your domain.
                </InfoTip>
              </p>
              <p className="text-[11px] text-muted">{selfReg ? "Customers can sign up at /pppoe/register" : "Off"}</p>
            </div>
            <Switch
              on={selfReg}
              label="PPPoE self-registration"
              onClick={() => updateHotspotPolicySettings({ pppoeSelfRegistrationEnabled: !selfReg })}
            />
          </article>
        </div>
      </div>
    </section>
  );
}
