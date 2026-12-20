"use client";

// Edit an access point in a pop-up, so you stay on the list.

import { useState, type FormEvent } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";

export function EditAccessPointModal({ apId, onClose }: { apId: string; onClose: () => void }) {
  const { findAccessPoint, updateAccessPoint, routers, cloudGateways, businessLocations, showToast } = useDashboard();
  const ap = findAccessPoint(apId);

  const [name, setName] = useState(ap?.name ?? "");
  const [macAddress, setMacAddress] = useState(ap?.macAddress ?? "");
  const [ipAddress, setIpAddress] = useState(ap?.ipAddress ?? "");
  const [model, setModel] = useState(ap?.model ?? "");
  const [siteId, setSiteId] = useState(ap?.siteId ?? "");
  const [routerIp, setRouterIp] = useState(ap?.routerIp ?? "");

  if (!ap) return null;

  const routersForSite = siteId ? routers.filter((r) => r.siteId === siteId) : routers;
  const gatewaysForSite = siteId ? cloudGateways.filter((r) => r.siteId === siteId) : cloudGateways;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !macAddress.trim() || !ipAddress.trim()) {
      showToast("Name, MAC address and IP address are required.");
      return;
    }
    const saved = updateAccessPoint(apId, {
      name: name.trim(),
      macAddress: macAddress.trim(),
      ipAddress: ipAddress.trim(),
      model: model.trim(),
      siteId: siteId || null,
      routerIp: routerIp || null,
    });
    if (saved) onClose();
  }

  return (
    <ModalFrame title="Edit Access Point" subtitle={ap.name} onClose={onClose} widthClass="max-w-2xl" testId="edit-ap-modal">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-5 rounded-xl bg-surface p-5 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Name <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              MAC Address <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={macAddress}
              onChange={(event) => setMacAddress(event.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-focus"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              IP Address <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={ipAddress}
              onChange={(event) => setIpAddress(event.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-focus"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Model</span>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>
        </div>

        <div className="rounded-xl bg-surface p-5">
          <p className="mb-1 text-sm font-bold text-ink">Site &amp; Router (optional)</p>
          <p className="mb-4 text-xs text-faint">
            Both are optional. Set the router back to &quot;No router&quot;
            to disconnect it and run this access point standalone.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Site / Business</span>
              <select
                value={siteId}
                onChange={(event) => {
                  setSiteId(event.target.value);
                  setRouterIp("");
                }}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                <option value="">No site</option>
                {businessLocations.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Router</span>
              <select
                value={routerIp}
                onChange={(event) => setRouterIp(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                <option value="">No router — standalone</option>
                {routersForSite.length > 0 && (
                  <optgroup label="Routers">
                  {routersForSite.map((r) => (
                    <option key={r.ip} value={r.ip}>
                      {r.name.split(" (")[0]}
                    </option>
                  ))}
                  </optgroup>
                )}
                {gatewaysForSite.length > 0 && (
                  <optgroup label="Cloud gateways">
                    {gatewaysForSite.map((r) => (
                      <option key={r.ip} value={r.ip}>{r.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 border-t border-line pt-4">
          <button type="submit" data-testid="edit-ap-save" className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
            Save Changes
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2 hover:bg-soft">
            Cancel
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
