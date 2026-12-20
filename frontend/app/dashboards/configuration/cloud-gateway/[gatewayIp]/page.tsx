"use client";

// One cloud gateway: whether customers are using it, its access points with live on/off,
// and what to type into the access points.

import { use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Cloud, Plus, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { apLive, ago } from "@/components/dashboard/accesspoints/apLive";
import { CloudGatewaySteps } from "@/components/dashboard/cloudgateway/CloudGatewaySteps";
import { CLOUD_BRANDS, gatewayActivity, type CloudBrand } from "@/components/dashboard/cloudgateway/cloudGateway";

export default function CloudGatewayDetail({ params }: { params: Promise<{ gatewayIp: string }> }) {
  const { gatewayIp } = use(params);
  const ip = decodeURIComponent(gatewayIp);
  const navigate = useRouter();
  const { routers, cloudGateways, accessPoints, businessLocations, users, updateRouterDetails, deleteRouter, showToast } = useDashboard();
  const gateway = cloudGateways.find((r) => r.ip === ip);
  const devices = [...routers, ...cloudGateways];

  if (!gateway) {
    return (
      <section className="w-full">
        <p className="text-sm text-muted">This cloud gateway may have been removed.</p>
        <Link href="/dashboards/configuration/cloud-gateway" className="mt-2 inline-block text-sm font-semibold text-ink underline">Back to Cloud Gateway</Link>
      </section>
    );
  }

  const act = gatewayActivity(gateway);
  const aps = accessPoints.filter((ap) => ap.routerIp === gateway.ip);
  const live = aps.map((ap) => ({ ap, st: apLive(ap, devices) }));
  const online = users.filter((u) => u.routerIp === gateway.ip && u.status === "Active").length;
  const site = businessLocations.find((s) => s.id === gateway.siteId);

  function remove() {
    askConfirm(`Remove cloud gateway "${gateway!.name}"? Its access points stay in your list but stop being checked.`).then((ok) => {
      if (!ok) return;
      deleteRouter(gateway!.ip);
      navigate.push("/dashboards/configuration/cloud-gateway");
    });
  }

  const facts: [string, string][] = [
    ["Status", act.label],
    ["Brand", CLOUD_BRANDS[(gateway.cloudBrand ?? "other") as CloudBrand].label],
    ["Site", site ? site.name : "No site"],
    ["Customers online", String(online)],
    ["Last login page opened", gateway.lastPortalAt ? ago(gateway.lastPortalAt) : "Not yet"],
  ];

  return (
    <section className="w-full">
      <Link href="/dashboards/configuration/cloud-gateway" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft size={14} /> Cloud Gateway
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className={`grid h-11 w-11 place-items-center rounded-xl ${act.active ? "bg-emerald-50 text-emerald-600" : "bg-soft text-muted"}`}>
          <Cloud size={20} />
        </span>
        <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl" data-testid="cg-title">{gateway.name}</h1>
        <button type="button" onClick={remove} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-soft" data-testid="cg-remove">
          <Trash2 size={15} /> Remove
        </button>
      </div>

      <div className="mb-6 flex flex-wrap divide-x divide-line rounded-2xl border border-line bg-surface" data-testid="cg-facts">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-[150px] flex-1 px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{k}</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-ink">{v}</p>
          </div>
        ))}
      </div>

      <article className="mb-6 rounded-2xl border border-line bg-surface p-5" data-testid="cg-aps">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="text-base font-bold text-ink">Access points &amp; routers</p>
          <InfoTip>
            An access point shows as serving when it has asked HotspotPro about a customer in the last 15 minutes. With no customers it stays quiet, so it shows the last time it
            served one instead of &quot;off&quot;. Add each device with its MAC address so HotspotPro can tell them apart. Routers here are TP-Link, OpenWrt or other routers whose WiFi
            logs customers in through this gateway; a MikroTik or Ruijie is its own gateway and is added under Routers.
          </InfoTip>
          <Link
            href={`/dashboards/configuration/access-points/create?router=${encodeURIComponent(gateway.ip)}`}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-soft"
            data-testid="cg-add-ap"
          >
            <Plus size={14} /> Add access point
          </Link>
          <Link
            href={`/dashboards/configuration/access-points/create?router=${encodeURIComponent(gateway.ip)}&kind=router`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-soft"
            data-testid="cg-add-router"
          >
            <Plus size={14} /> Add router
          </Link>
        </div>
        {live.length === 0 ? (
          <p className="text-sm text-faint">No access points or routers added yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {live.map(({ ap, st }) => (
              <Link key={ap.id} href={`/dashboards/configuration/access-points/${ap.id}/edit`} data-testid="cg-ap" className="rounded-xl border border-line p-3 hover:bg-soft">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: st.state === "on" ? "#16a34a" : "#9ca3af" }} />
                  <p className="min-w-0 flex-1 truncate font-semibold text-ink">{ap.name}</p>
                  {ap.kind === "router" && <span className="rounded bg-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted">Router</span>}
                  <span className="text-xs text-muted">{st.state === "on" ? "Serving" : "Quiet"}</span>
                </div>
                <p className="mt-1 truncate font-mono text-xs text-ink-2">{ap.macAddress}</p>
                <p className="mt-0.5 truncate text-xs text-faint">{st.note}</p>
              </Link>
            ))}
          </div>
        )}
      </article>

      <p className="mb-3 text-base font-bold text-ink">Set up the access points</p>
      <CloudGatewaySteps
        gateway={gateway}
        onLoginUrl={(url) => {
          if (url && !/^https?:\/\//.test(url)) return showToast("The login address starts with http:// or https://");
          updateRouterDetails(gateway.ip, { cloudLoginUrl: url || undefined });
          showToast("Login address saved.");
        }}
      />
    </section>
  );
}
