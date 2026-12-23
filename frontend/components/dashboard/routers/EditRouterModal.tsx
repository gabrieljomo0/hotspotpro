"use client";

// Edit a router's identity and connection details in a pop-up, so you never
// leave the page you are on.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";

export function EditRouterModal({ router, onClose }: { router: RouterInfo; onClose: () => void }) {
  const navRouter = useRouter();
  const { updateRouterDetails, requestConfirmAction } = useDashboard();

  const [showApiPassword, setShowApiPassword] = useState(false);
  const [showLegacyPassword, setShowLegacyPassword] = useState(false);

  const [form, setForm] = useState(() => ({
    name: router.name,
    ip: router.ip.startsWith("pending-") ? "" : router.ip,
    port: router.port ?? 8728,
    apiUsername: router.apiUsername ?? "",
    apiPassword: router.apiPassword ?? "",
    legacyUsername: router.legacyUsername ?? "",
    legacyPassword: router.legacyPassword ?? "",
    status: router.status ?? "",
    description: router.description ?? "",
    lastConnectedAt: router.lastConnectedAt ?? "",
    lastError: router.lastError ?? "",
    isDefault: router.isDefault ?? false,
    bypassModeEnabled: router.bypassModeEnabled ?? false,
  }));

  function handleSave() {
    if (!form.name.trim()) return;
    updateRouterDetails(router.ip, {
      name: form.name.trim(),
      port: form.port,
      apiUsername: form.apiUsername,
      apiPassword: form.apiPassword,
      legacyUsername: form.legacyUsername,
      legacyPassword: form.legacyPassword,
      description: form.description,
      isDefault: form.isDefault,
      bypassModeEnabled: form.bypassModeEnabled,
    });
    onClose();
  }

  function handleDelete() {
    onClose();
    requestConfirmAction({
      type: "remove-router",
      routerIp: router.ip,
      routerName: router.name,
    });
    navRouter.push("/dashboards/configuration/routers");
  }

  return (
    <ModalFrame title="Edit MikroTik" subtitle={router.name} onClose={onClose} widthClass="max-w-3xl" testId="edit-router-modal">
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">MikroTik Identity *</span>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Ip address</span>
            <input value={form.ip} placeholder="Learned automatically during provisioning" onChange={(e) => setForm((f) => ({ ...f, ip: e.target.value }))} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Port</span>
            <input type="number" value={form.port} onChange={(e) => setForm((f) => ({ ...f, port: Number(e.target.value) }))} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">API Username</span>
            <input value={form.apiUsername} onChange={(e) => setForm((f) => ({ ...f, apiUsername: e.target.value }))} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">API Password</span>
            <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
              <input type={showApiPassword ? "text" : "password"} value={form.apiPassword} onChange={(e) => setForm((f) => ({ ...f, apiPassword: e.target.value }))} className="h-11 w-full px-3 text-sm outline-none" />
              <button type="button" aria-label="Show or hide password" onClick={() => setShowApiPassword((c) => !c)} className="flex items-center px-3 text-faint">
                {showApiPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Legacy Username</span>
            <input value={form.legacyUsername} onChange={(e) => setForm((f) => ({ ...f, legacyUsername: e.target.value }))} className="h-11 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-focus" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Legacy Password</span>
            <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
              <input type={showLegacyPassword ? "text" : "password"} value={form.legacyPassword} onChange={(e) => setForm((f) => ({ ...f, legacyPassword: e.target.value }))} className="h-11 w-full px-3 text-sm outline-none" />
              <button type="button" aria-label="Show or hide password" onClick={() => setShowLegacyPassword((c) => !c)} className="flex items-center px-3 text-faint">
                {showLegacyPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Status</span>
            <input value={form.status} disabled className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-faint outline-none" />
          </label>
        </div>

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-ink-2">Description</span>
          <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className="w-full rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-focus" />
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-ink-2">Last connected at</span>
          <input value={form.lastConnectedAt} disabled className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-faint outline-none" />
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-ink-2">Last error</span>
          <textarea value={form.lastError} disabled rows={2} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-faint outline-none" />
        </label>

        <label className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setForm((f) => ({ ...f, isDefault: !f.isDefault }))}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.isDefault ? "bg-primary" : "bg-line"}`}
          >
            <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${form.isDefault ? "translate-x-5" : "translate-x-0.5"}`} />
          </button>
          <span className="text-sm font-semibold text-ink-2">Is default *</span>
        </label>

        <article className="rounded-2xl border border-line-soft bg-surface p-5">
          <h3 className="text-base font-bold text-ink">Connection Mode</h3>
          <p className="mb-4 text-xs text-faint">Choose how this router connects to the billing server</p>

          <div className="rounded-xl bg-surface p-4 text-xs text-muted">
            <p className="mb-1"><strong className="text-ink-2">Standard Mode:</strong> Recommended for most routers.</p>
            <p className="mb-1"><strong className="text-ink-2">Alternative Mode:</strong> Use only when instructed by support.</p>
            <p>Changing this setting may require re-provisioning the router.</p>
          </div>

          <label className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, bypassModeEnabled: !f.bypassModeEnabled }))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.bypassModeEnabled ? "bg-primary" : "bg-line"}`}
            >
              <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${form.bypassModeEnabled ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
            <span className="text-sm font-semibold text-ink-2">Enable Bypass Mode</span>
          </label>
          <p className="mt-1 text-xs text-faint">Only enable this when instructed by support.</p>

          {form.bypassModeEnabled && (
            <div className="mt-3 rounded-xl border border-line bg-surface p-3">
              <p className="text-sm font-bold text-ink">Bypass Mode Enabled</p>
              <p className="text-xs text-faint">This router will use an alternative connectivity profile after re-provisioning.</p>
            </div>
          )}
        </article>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div className="flex gap-3">
            <button type="button" data-testid="edit-router-save" onClick={handleSave} className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
              Save changes
            </button>
            <button type="button" onClick={onClose} className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2 hover:bg-soft">
              Cancel
            </button>
          </div>
          <button type="button" onClick={handleDelete} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
            Delete router
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
