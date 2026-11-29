"use client";

// The factory details printed on the sticker at the back of the MikroTik: admin password and the
// default Wi-Fi name / password. A router cannot report these itself, so the owner types them in
// once and they are kept with the router (hidden from agent logins on the server). The serial
// number is filled in automatically from the router's check-in.

import { useState } from "react";
import { Copy, Eye, EyeOff, Pencil } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";

function Secret({ label, value, testId }: { label: string; value?: string; testId: string }) {
  const { showToast } = useDashboard();
  const [show, setShow] = useState(false);
  return (
    <div data-testid={testId}>
      <p className="text-xs text-[#737373]">{label}</p>
      {value ? (
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold text-[#1a1a1a]">{show ? value : "•".repeat(10)}</span>
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? `Hide ${label}` : `Show ${label}`} className="rounded p-1 text-[#525252] hover:bg-[#f4f4f4]">
            {show ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(value);
              showToast(`${label} copied.`);
            }}
            aria-label={`Copy ${label}`}
            className="rounded p-1 text-[#525252] hover:bg-[#f4f4f4]"
          >
            <Copy size={14} />
          </button>
        </div>
      ) : (
        <p className="text-sm text-[#a3a3a3]">Not added</p>
      )}
    </div>
  );
}

export function RouterLabelCard({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const [editing, setEditing] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [wifiName, setWifiName] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");

  function startEdit() {
    setAdminPassword(router.labelAdminPassword ?? "");
    setWifiName(router.labelWifiName ?? "");
    setWifiPassword(router.labelWifiPassword ?? "");
    setEditing(true);
  }

  function save() {
    updateRouterDetails(router.ip, {
      labelAdminPassword: adminPassword.trim(),
      labelWifiName: wifiName.trim(),
      labelWifiPassword: wifiPassword.trim(),
    });
    setEditing(false);
    showToast("Router label details saved.");
  }

  const input = "h-10 w-full rounded-lg border border-[#d4d4d4] bg-white px-3 font-mono text-sm outline-none focus:border-[#1a1a1a]";

  return (
    <div data-testid="router-label-card" className="mt-4 rounded-xl border border-[#e6e6e6] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[#1a1a1a]">Router label (sticker on the back)</p>
          <p className="text-xs text-[#a3a3a3]">The factory login and Wi-Fi details printed on the router, kept here so you never lose them.</p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={startEdit}
            data-testid="router-label-edit"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#e6e6e6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1a1a1a] hover:bg-[#f4f4f4]"
          >
            <Pencil size={13} />
            {router.labelAdminPassword || router.labelWifiPassword || router.labelWifiName ? "Edit" : "Add details"}
          </button>
        )}
      </div>

      {editing ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#525252]">Admin password</span>
            <input data-testid="label-admin-password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} autoComplete="off" className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#525252]">Wi-Fi name (SSID)</span>
            <input data-testid="label-wifi-name" value={wifiName} onChange={(e) => setWifiName(e.target.value)} autoComplete="off" className={input} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#525252]">Wi-Fi password</span>
            <input data-testid="label-wifi-password" value={wifiPassword} onChange={(e) => setWifiPassword(e.target.value)} autoComplete="off" className={input} />
          </label>
          <div className="flex gap-2 sm:col-span-3">
            <button type="button" onClick={save} data-testid="router-label-save" className="rounded-lg bg-[#1a1a1a] px-4 py-2 text-xs font-bold text-white hover:bg-[#111111]">
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-[#e6e6e6] bg-white px-4 py-2 text-xs font-semibold text-[#525252]">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <p className="text-xs text-[#737373]">Admin username</p>
            <p className="font-mono text-sm font-semibold text-[#1a1a1a]">admin</p>
          </div>
          <Secret label="Admin password" value={router.labelAdminPassword} testId="label-admin-password-view" />
          <div>
            <p className="text-xs text-[#737373]">Wi-Fi name (SSID)</p>
            <p className="text-sm font-semibold text-[#1a1a1a]">{router.labelWifiName || <span className="font-normal text-[#a3a3a3]">Not added</span>}</p>
          </div>
          <Secret label="Wi-Fi password" value={router.labelWifiPassword} testId="label-wifi-password-view" />
          <div>
            <p className="text-xs text-[#737373]">Serial number</p>
            <p className="font-mono text-sm font-semibold text-[#1a1a1a]">{router.hardwareSerial || <span className="font-sans font-normal text-[#a3a3a3]">Shows after check-in</span>}</p>
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-[#a3a3a3]">
        These are the factory defaults. If someone changed the admin password, the label one no longer works; the HotspotPro login above still does.
      </p>
    </div>
  );
}
