"use client";

// Wi-Fi on the router, from the site: switch the radios ON or OFF, and set or remove the Wi-Fi
// password. Saved on the router record; the router applies it on its next check-in (~10 seconds).

import { useState, type ReactNode } from "react";
import { Eye, EyeOff, Wifi, WifiOff } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { InlineSaveCancel } from "@/components/dashboard/shared/InlineSaveCancel";

function passwordProblem(value: string) {
  if (!value) return "";
  if (value.length < 8 || value.length > 63) return "A Wi-Fi password needs 8 to 63 characters.";
  if (/["$\\']/.test(value)) return "Quotes, $ and backslashes cannot be used.";
  return "";
}

export function RouterWifiCard({
  router,
  ssidField,
  note,
}: {
  router: RouterInfo;
  /** When given (Hotspot -> Network), the editable Wi-Fi name shown inside this card. */
  ssidField?: ReactNode;
  /** Extra line under the card heading. */
  note?: string;
}) {
  const { updateRouterDetails, showToast } = useDashboard();
  const savedOn = router.wifiEnabled !== false;
  // The switch is a draft until Save; Cancel puts it back.
  const [draftOn, setDraftOn] = useState<boolean | null>(null);
  const on = draftOn ?? savedOn;
  const switchDirty = draftOn !== null && draftOn !== savedOn;
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const problem = passwordProblem(password);

  function toggle() {
    setDraftOn(!on);
  }

  function saveSwitch() {
    updateRouterDetails(router.ip, { wifiEnabled: on });
    setDraftOn(null);
    showToast(on ? "Saved: Wi-Fi turns ON on the router within ~10 seconds." : "Saved: Wi-Fi turns OFF on the router within ~10 seconds.");
  }

  function savePassword() {
    if (problem) return;
    updateRouterDetails(router.ip, { wifiPassword: password });
    setEditing(false);
    showToast(password ? "Wi-Fi password saved. The router applies it within ~10 seconds." : "Wi-Fi is open again (no password).");
  }

  return (
    <article data-testid="router-wifi-card" className="rounded-2xl border border-[#e6e6e6] bg-white p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="flex flex-wrap items-center gap-3">
        {on ? <Wifi size={18} className="text-[#1a1a1a]" /> : <WifiOff size={18} className="text-red-600" />}
        <h3 className="text-base font-bold text-[#1a1a1a]">Wi-Fi</h3>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          data-testid="wifi-switch"
          onClick={toggle}
          className={`ml-auto inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold shadow-sm transition ${
            on ? "bg-[#1a1a1a] text-white" : "bg-slate-300 text-slate-700 hover:bg-slate-400"
          }`}
        >
          <span className={`flex h-4 w-8 items-center rounded-full p-0.5 ${on ? "justify-end bg-[#111111]" : "justify-start bg-white"}`}>
            <span className="h-3 w-3 rounded-full bg-white shadow" />
          </span>
          Wi-Fi {on ? "ON" : "OFF"}
        </button>
        {switchDirty && <InlineSaveCancel testId="wifi-switch-confirm" onSave={saveSwitch} onCancel={() => setDraftOn(null)} />}
      </div>
      {note && <p className="mt-1 text-sm text-[#737373]">{note}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          {ssidField ?? (
            <>
              <p className="text-xs text-[#737373]">Network name (SSID)</p>
              <p className="text-sm font-semibold text-[#1a1a1a]">{router.wifiSsid || router.name}</p>
            </>
          )}
        </div>
        <div>
          <p className="text-xs text-[#737373]">Password</p>
          {editing ? (
            <div className="mt-1 space-y-2">
              <div className="flex gap-2">
                <input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={63}
                  autoComplete="new-password"
                  data-testid="wifi-password-edit"
                  placeholder="Empty = open Wi-Fi"
                  className="h-10 w-full rounded-lg border border-[#d4d4d4] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
                />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="rounded-lg border border-[#e6e6e6] px-2 text-[#525252]">
                  {show ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              {problem && <p className="text-xs text-red-600">{problem}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={savePassword} disabled={!!problem} data-testid="wifi-password-save" className="rounded-lg bg-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                  Save
                </button>
                <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-[#e6e6e6] px-3 py-1.5 text-xs font-semibold text-[#525252]">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-[#1a1a1a]">{router.wifiPassword ? "Set (WPA2/WPA3)" : "None (open Wi-Fi, voucher login)"}</p>
              <button
                type="button"
                data-testid="wifi-password-change"
                onClick={() => {
                  setPassword(router.wifiPassword ?? "");
                  setEditing(true);
                }}
                className="text-xs font-semibold text-[#1a1a1a] underline"
              >
                {router.wifiPassword ? "Change" : "Add password"}
              </button>
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-[#a3a3a3]">
        {on
          ? "Customers join this Wi-Fi and log in on the voucher page. Turning it off stops every radio on the router; wired ports keep working."
          : "Wi-Fi is off: no radio on this router broadcasts. Turn it on to bring the network back."}
      </p>
    </article>
  );
}
