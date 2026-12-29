"use client";

// Configuration → Access Points: one card per access point, with status chips and a search on top.

import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { DevicePicture } from "@/components/dashboard/routers/RouterPicture";
import { apHealth, apModel } from "@/components/dashboard/routers/deviceHealth";
import { useState } from "react";
import Link from "next/link";
import { Building2, Pencil, Plus, Router as RouterIcon, Search, Trash2, Users, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { EditAccessPointModal } from "@/components/dashboard/accesspoints/EditAccessPointModal";
import { FoundDevices, useMapDevices } from "@/components/dashboard/networkmap/FoundDevices";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { apLive, ago } from "@/components/dashboard/accesspoints/apLive";

type Show = "all" | "online" | "offline" | "unknown";

export default function AccessPointsPage() {
  const { accessPoints: allAccessPoints, routers, cloudGateways, businessLocations, deleteAccessPoint } = useDashboard();
  // Devices on a Virtual Gateway are shown on that gateway's page, not here.
  const accessPoints = allAccessPoints.filter((ap) => !cloudGateways.some((g) => g.ip === ap.routerIp));
  const { found, added } = useMapDevices();
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [editingApId, setEditingApId] = useState<string | null>(null);

  // Real on/off from the linked router (ping + discovery), not a saved status.
  const live = new Map(accessPoints.map((ap) => [ap.id, apLive(ap, routers)]));
  const stateOf = (id: string) => live.get(id)?.state ?? "unknown";
  const online = accessPoints.filter((ap) => stateOf(ap.id) === "on").length;
  const offline = accessPoints.filter((ap) => stateOf(ap.id) === "off").length;
  const q = query.trim().toLowerCase();
  const visible = accessPoints.filter((ap) => {
    if (show === "online" && stateOf(ap.id) !== "on") return false;
    if (show === "offline" && stateOf(ap.id) !== "off") return false;
    if (show === "unknown" && stateOf(ap.id) !== "unknown") return false;
    if (!q) return true;
    return [ap.name, ap.macAddress, ap.ipAddress, ap.model ?? ""].some((s) => s.toLowerCase().includes(q));
  });

  function handleDelete(id: string, name: string) {
    askConfirm(`Remove access point "${name}"?`).then((ok) => {
      if (ok) deleteAccessPoint(id);
    });
  }

  const chips: { key: Show; label: string; count: number; dot: string }[] = [
    { key: "all", label: "All", count: accessPoints.length, dot: "bg-ink-2" },
    { key: "online", label: "Online", count: online, dot: "bg-emerald-500" },
    { key: "offline", label: "Offline", count: offline, dot: "bg-red-500" },
    { key: "unknown", label: "Not checked", count: accessPoints.length - online - offline, dot: "bg-slate-400" },
  ];

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Access Points
          <InfoTip label="About access points">
            The Wi-Fi access points on your network. An access point can work on its own, or be linked to a router or a site so you
            can see where it is. A router isn&apos;t required.
          </InfoTip>
        </h1>
        <Link
          href="/dashboards/configuration/access-points/create"
          data-testid="ap-add"
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <Plus size={16} />
          Add Access Point
        </Link>
      </div>

      <FoundDevices found={found} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            data-testid={`ap-chip-${chip.key}`}
            aria-pressed={show === chip.key}
            onClick={() => setShow(chip.key)}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
              show === chip.key ? "border-focus bg-surface text-ink ring-1 ring-focus" : "border-line bg-surface text-ink-2 hover:border-line-strong"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${chip.dot}`} />
            {chip.label}
            <span className="tabular-nums text-faint">{chip.count}</span>
          </button>
        ))}
        <label className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
          <Search size={14} className="text-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, MAC, IP or model"
            className="w-44 bg-transparent outline-none placeholder:text-faint"
          />
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="ap-empty">
          <Wifi size={28} className="mx-auto text-faint" />
          <p className="mt-2 text-sm font-semibold text-ink">{accessPoints.length === 0 ? (found.length ? "None added by hand" : "No access points yet") : "Nothing matches"}</p>
          {accessPoints.length === 0 ? (
            <Link href="/dashboards/configuration/access-points/create" className="mt-1 inline-block text-xs font-semibold text-ink underline">
              Add your first access point
            </Link>
          ) : (
            <p className="mt-0.5 text-xs text-muted">Try another filter or search.</p>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="ap-grid">
          {visible.map((ap) => {
            const site = businessLocations.find((s) => s.id === ap.siteId);
            const linkedRouter = routers.find((r) => r.ip === ap.routerIp);
            const st = live.get(ap.id)!;
            const isOnline = st.state === "on";
            const health = apHealth(ap, routers, st);
            return (
              <article key={ap.id} className="flex flex-col rounded-2xl border border-line bg-surface p-4" data-testid="ap-card">
                <div className="flex items-start gap-3">
                  <DevicePicture mac={ap.macAddress} model={apModel(ap, routers)} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/dashboards/configuration/access-points/${ap.id}/edit`} className="block truncate font-semibold text-ink hover:underline">
                      {ap.name}
                    </Link>
                    <p className="truncate text-xs text-muted">{apModel(ap, routers) || "Model not reported yet"}</p>
                  </div>
                  <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-0.5 text-right text-[11px]" data-testid="ap-live" title={health.reasons.join("\n")}>
                    <HealthTag level={health.level} label={isOnline ? "Online" : st.state === "off" ? "Offline" : "Not checked"} reasons={health.reasons} testId="ap-health" />
                    <span className="text-faint">{isOnline ? (st.lastSeenAt ? ago(st.lastSeenAt) : "") : st.note}</span>
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-soft/60 px-2.5 py-2">
                    <dt className="text-[11px] font-semibold text-muted">IP</dt>
                    <dd className="truncate font-mono text-ink">{ap.ipAddress || "—"}</dd>
                  </div>
                  <div className="rounded-lg bg-soft/60 px-2.5 py-2">
                    <dt className="text-[11px] font-semibold text-muted">MAC</dt>
                    <dd className="truncate font-mono text-ink">{ap.macAddress || "—"}</dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {isOnline && added.get(ap.id) && (
                    <span data-testid="ap-active" title="Customers online on it now, as on Active Users" className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink">
                      <Users size={11} />
                      {added.get(ap.id)!.active} online
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                    <Building2 size={11} />
                    {site ? site.name : "No site"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                    <RouterIcon size={11} />
                    {linkedRouter ? linkedRouter.name.split(" (")[0] : "Standalone"}
                  </span>
                </div>

                <div className="mt-3 flex gap-2 border-t border-line-soft pt-3">
                  <button
                    type="button"
                    data-testid="ap-edit"
                    onClick={() => setEditingApId(ap.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft"
                  >
                    <Pencil size={13} />
                    Edit
                  </button>
                  <button
                    type="button"
                    data-testid="ap-delete"
                    onClick={() => handleDelete(ap.id, ap.name)}
                    aria-label={`Remove ${ap.name}`}
                    className="grid h-8 w-9 place-items-center rounded-lg border border-red-200 bg-surface text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {editingApId && <EditAccessPointModal apId={editingApId} onClose={() => setEditingApId(null)} />}
    </section>
  );
}
