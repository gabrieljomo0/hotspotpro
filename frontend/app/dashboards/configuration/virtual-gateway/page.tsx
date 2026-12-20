"use client";

// Configuration → Virtual Gateway: sites run by access points and routers of any brand, with HotspotPro as
// their gateway in the cloud (login page, voucher checks by RADIUS, usage), so no MikroTik is needed there.

import Link from "next/link";
import { Building2, Cloud, Plus, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { VG_BRANDS, deviceState, gatewayActivity, gatewayDevices } from "@/components/dashboard/virtualgateway/virtualGateway";

export default function VirtualGatewayPage() {
  const { cloudGateways: gateways, accessPoints, businessLocations } = useDashboard();

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Virtual Gateway
          <InfoTip label="About Virtual Gateway">
            Run a hotspot with no MikroTik in charge. Plug access points and routers of any brand into one virtual gateway: TP-Link Omada, Ruijie, Cudy, MikroTik
            access points, Ubiquiti UniFi, Grandstream, OpenWrt and others. They show your HotspotPro login page (UniFi uses its own), HotspotPro checks every voucher
            and sets its time, data and speed, and sales, vouchers and Active Users work as usual. A device needs a captive portal with RADIUS; very basic ones without
            it still need a MikroTik in front. This is separate from Routers and from the Access Points list.
          </InfoTip>
        </h1>
        <Link
          href="/dashboards/configuration/virtual-gateway/create"
          data-testid="cg-add"
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <Plus size={16} />
          Add Virtual Gateway
        </Link>
      </div>

      {gateways.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="cg-empty">
          <Cloud size={28} className="mx-auto text-faint" />
          <p className="mt-2 font-semibold text-ink">No virtual gateways yet</p>
          <Link href="/dashboards/configuration/virtual-gateway/create" className="mt-1 inline-block text-xs font-semibold text-ink underline">
            Add your first virtual gateway
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="cg-grid">
          {gateways.map((g) => {
            const act = gatewayActivity(g);
            const aps = gatewayDevices(g, accessPoints);
            const serving = aps.filter((d) => deviceState(g, d.macAddress).state === "serving").length;
            const brands = [...new Set(aps.map((d) => VG_BRANDS[d.brand]?.label ?? "Other brand"))];
            const site = businessLocations.find((s) => s.id === g.siteId);
            return (
              <Link
                key={g.ip}
                href={`/dashboards/configuration/virtual-gateway/${encodeURIComponent(g.ip)}`}
                data-testid="cg-card"
                className="flex flex-col rounded-2xl border border-line bg-surface p-4 hover:bg-soft/40"
              >
                <div className="flex items-start gap-3">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${act.active ? "bg-emerald-50 text-emerald-600" : "bg-soft text-muted"}`}>
                    <Cloud size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{g.name}</p>
                    <p className="truncate text-xs text-muted">{brands.length ? brands.join(" · ") : "No devices plugged in yet"}</p>
                    <p className={`mt-1 inline-flex items-center gap-1 text-[11px] font-bold ${act.active ? "text-emerald-700" : "text-muted"}`} data-testid="cg-activity">
                      <span className={`h-1.5 w-1.5 rounded-full ${act.active ? "bg-emerald-500" : "bg-slate-400"}`} />
                      {act.label}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                    <Building2 size={11} />
                    {site ? site.name : "No site"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                    <Wifi size={11} />
                    {(() => {
                      const nRouters = aps.filter((ap) => ap.kind === "router").length;
                      const nAps = aps.length - nRouters;
                      const parts = [`${nAps} access point${nAps === 1 ? "" : "s"}`];
                      if (nRouters) parts.push(`${nRouters} router${nRouters === 1 ? "" : "s"}`);
                      if (aps.length) parts.push(`${serving} serving now`);
                      return parts.join(" · ");
                    })()}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
