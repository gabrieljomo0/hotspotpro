"use client";

// Configuration → PPPoE. Where PPPoE is set up: which routers run a PPPoE
// server (and on what network), which packages are sold over PPPoE, and
// whether customers can register themselves. Subscribers live under
// PPPoE → Customers (/dashboards/pppoe).

import Link from "next/link";
import { useState } from "react";
import { Check, Package as PackageIcon, RadioTower, Router as RouterIcon, UserPlus } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { PppoeTabs } from "@/components/dashboard/pppoe/PppoeParts";
import { localizeAmountString } from "@/components/dashboard/shared/currency";

const NETWORK_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;

function validNetwork(value: string | null | undefined) {
  // A router with no PPPoE network saved yet has none: not valid, but no crash.
  const m = NETWORK_PATTERN.exec((value ?? "").trim());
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

  function networkOf(ip: string, saved: string) {
    return drafts[ip] ?? saved ?? "";
  }

  return (
    <section className="w-full">
      <h2 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
        <RadioTower className="text-ink" size={30} />
        PPPoE
      </h2>
      <p className="mb-4 max-w-2xl text-sm text-muted md:text-base">
        Set up wired PPPoE internet (fiber / DSL) for subscribers: choose the routers that run it, the packages
        sold over it, and whether customers can register online.
      </p>
      <PppoeTabs />

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        {[
          { label: "Routers running PPPoE", value: `${pppoeRouters.length} of ${routers.length}`, icon: RouterIcon },
          { label: "PPPoE packages", value: `${activePackages.length} active`, icon: PackageIcon },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-line bg-surface p-5">
              <Icon size={18} className="text-ink" />
              <p className="mt-3 text-xs font-semibold text-muted">{card.label}</p>
              <p className="mt-1 text-xl font-bold text-ink">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* PPPoE servers */}
      <article className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h3 className="text-lg font-bold text-ink">PPPoE servers</h3>
          <p className="text-sm text-muted">
            Turn PPPoE on for a router and pick the address range its subscribers get. A router picks up changes the
            next time its setup script runs (open the router and use <strong>Update Script</strong> in its actions menu).
          </p>
        </div>

        {routers.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted">
            No routers yet.{" "}
            <Link href="/dashboards/configuration/routers/create" className="font-semibold text-ink">
              Add a router
            </Link>{" "}
            to set up PPPoE.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-soft-2 text-xs text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">Router</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">PPPoE network</th>
                  <th className="px-5 py-3 text-right font-semibold">PPPoE</th>
                </tr>
              </thead>
              <tbody>
                {routers.map((router) => {
                  const draft = networkOf(router.ip, router.pppoeNetwork);
                  const dirty = draft !== router.pppoeNetwork;
                  const valid = validNetwork(draft);
                  return (
                    <tr key={router.ip} className="border-t border-line-soft">
                      <td className="px-5 py-3">
                        <Link href={`/dashboards/configuration/routers/${router.ip}`} className="font-semibold text-ink hover:text-ink">
                          {router.name}
                        </Link>
                        <p className="font-mono text-xs text-faint">{router.ip}</p>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            router.status === "Online" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {router.status}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <input
                            value={draft}
                            disabled={!router.pppoeEnabled}
                            onChange={(event) => setDrafts((current) => ({ ...current, [router.ip]: event.target.value }))}
                            aria-label={`PPPoE network for ${router.name}`}
                            className={`w-44 rounded-lg border px-3 py-2 font-mono text-xs outline-none focus:border-focus disabled:bg-soft-2 disabled:text-faint ${
                              dirty && !valid ? "border-focus" : "border-line-strong"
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
                              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                            >
                              <Check size={13} /> Save
                            </button>
                          )}
                        </div>
                        {dirty && !valid && <p className="mt-1 text-xs text-ink">Use a network like 192.168.91.0/24.</p>}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end">
                          <Switch
                            on={router.pppoeEnabled}
                            label={`PPPoE on ${router.name}`}
                            onClick={() => updateRouterDetails(router.ip, { pppoeEnabled: !router.pppoeEnabled })}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* PPPoE packages */}
      <article className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h3 className="text-lg font-bold text-ink">PPPoE packages</h3>
            <p className="text-sm text-muted">Packages with PPPoE switched on. Edit one to change its speed or price.</p>
          </div>
          <Link href="/dashboards/packages" className="rounded-lg border border-line-strong px-3 py-2 text-xs font-bold text-ink-2 hover:bg-soft">
            Manage packages
          </Link>
        </div>
        {pppoePackages.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted">
            No package is sold over PPPoE yet. Create or edit a package and turn on <strong>PPPoE</strong>.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-soft-2 text-xs text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">Package</th>
                  <th className="px-5 py-3 font-semibold">Speed (down / up)</th>
                  <th className="px-5 py-3 font-semibold">Validity</th>
                  <th className="px-5 py-3 font-semibold">Price</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {pppoePackages.map((pkg) => (
                  <tr key={pkg.id} className="border-t border-line-soft">
                    <td className="px-5 py-3 font-semibold text-ink">{pkg.name}</td>
                    <td className="px-5 py-3 text-ink-2">{pkg.downloadMbps} / {pkg.uploadMbps} Mbps</td>
                    <td className="px-5 py-3 text-ink-2">{pkg.validity}</td>
                    <td className="px-5 py-3 text-ink-2">{localizeAmountString(pkg.price)}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${pkg.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {pkg.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* Self-registration */}
      <article className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft text-ink">
              <UserPlus size={18} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-ink">Customer self-registration</h3>
              <p className="text-sm text-muted">
                Let new customers ask for PPPoE service online. You review each request and activate it yourself.
              </p>
              {hotspotPolicySettings.pppoeSelfRegistrationEnabled && (
                <p className="mt-2 text-xs text-muted">
                  Registration page: <code className="rounded bg-soft px-1">/pppoe/register</code> on your domain.
                </p>
              )}
            </div>
          </div>
          <Switch
            on={hotspotPolicySettings.pppoeSelfRegistrationEnabled}
            label="PPPoE self-registration"
            onClick={() => updateHotspotPolicySettings({ pppoeSelfRegistrationEnabled: !hotspotPolicySettings.pppoeSelfRegistrationEnabled })}
          />
        </div>
      </article>
    </section>
  );
}
