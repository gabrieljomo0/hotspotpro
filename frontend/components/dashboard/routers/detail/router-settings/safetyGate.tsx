"use client";

// Router settings can break a working hotspot. Three guards: a warning page before the settings show,
// a red banner that stays above them, and an "are you sure" box on every Apply.

import { useState } from "react";
import { AlertOctagon, AlertTriangle, ShieldAlert } from "lucide-react";

const ACK_KEY = "hp-router-settings-ack";

/** Asked again in every new browser session. */
export function hasAcknowledged() {
  try {
    return window.sessionStorage.getItem(ACK_KEY) === "yes";
  } catch {
    return false;
  }
}

export function SettingsWarningGate({ routerName, onContinue }: { routerName: string; onContinue: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div data-testid="rs-warning-gate" className="rounded-2xl border-2 border-[#dc2626] bg-[#fef2f2] p-6">
      <div className="flex items-start gap-3">
        <AlertOctagon size={30} className="shrink-0 text-[#dc2626]" />
        <div>
          <h3 className="text-lg font-black text-[#991b1b]">Warning: advanced router settings</h3>
          <p className="mt-1 text-sm font-semibold text-[#7f1d1d]">
            These settings change {routerName} directly. They are for people who know MikroTik RouterOS. A wrong change can break the
            setup HotspotPro made and stop the router working properly.
          </p>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-[#fecaca] bg-white p-4">
        <p className="text-sm font-bold text-[#1a1a1a]">A wrong change here can:</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[#1a1a1a]">
          <li>Cut the router off the internet. It then cannot check in, so HotspotPro cannot fix it remotely, and someone has to go to the site.</li>
          <li>Stop customers getting the login page, or let everyone online without a voucher.</li>
          <li>Lock you out of WinBox and remote access.</li>
          <li>Stop package speed limits working, or slow the whole network down.</li>
          <li>Disconnect every customer who is online right now.</li>
        </ul>
      </div>

      <div className="mt-4 rounded-xl border border-[#fde68a] bg-[#fffbeb] p-4 text-sm text-[#78350f]">
        <p className="font-bold">If you are not sure:</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          <li>Leave these settings alone. HotspotPro already set the router up correctly when it was added.</li>
          <li>Ask someone who knows MikroTik, or contact HotspotPro support, before changing anything.</li>
          <li>Try changes on a spare router first, never on a busy site.</li>
          <li>If something goes wrong while the router is still online, press Reprovision on this page to put HotspotPro&apos;s setup back.</li>
        </ul>
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm font-semibold text-[#1a1a1a]">
        <input type="checkbox" data-testid="rs-warning-ack" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#dc2626]" />
        I understand that changing these settings can stop this router working, and I take responsibility for the changes I make.
      </label>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          data-testid="rs-warning-continue"
          disabled={!sure}
          onClick={() => {
            try {
              window.sessionStorage.setItem(ACK_KEY, "yes");
            } catch {
              /* private mode: ask again next time */
            }
            onContinue();
          }}
          className="rounded-xl bg-[#dc2626] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#b91c1c] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Continue to router settings
        </button>
      </div>
    </div>
  );
}

export function WarningBanner() {
  return (
    <div data-testid="rs-warning-banner" className="flex items-start gap-2 rounded-xl border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-xs font-semibold text-[#991b1b]">
      <ShieldAlert size={16} className="mt-0.5 shrink-0" />
      <span>
        Expert settings. Changes go straight to the router and can break the hotspot or cut it off the internet. Only change what you understand.
      </span>
    </div>
  );
}

/** What can go wrong, per Apply button. */
const RISK: Record<string, { level: "high" | "medium"; text: string }> = {
  basic: {
    level: "high",
    text: "This changes the internet port, the hotspot and LAN networks and their ports. A mistake can cut the router off the internet (then only a site visit fixes it) and every customer online will be disconnected.",
  },
  security: {
    level: "high",
    text: "This changes how the router can be reached: WinBox, WebFig, SSH, allowed addresses, the firewall and the admin password. A mistake can lock you and HotspotPro out of the router.",
  },
  dns: {
    level: "medium",
    text: "This changes DNS and the clock. Wrong DNS servers stop websites and the login page opening; a wrong clock makes vouchers expire at the wrong time.",
  },
  bandwidth: { level: "medium", text: "This adds or removes speed limits. A wrong target or limit can slow down customers or the whole network." },
  hotspot: { level: "medium", text: "This changes the hotspot server and PPPoE server. Customers may need to log in again." },
  fw: {
    level: "high",
    text: "This changes firewall rules. FastTrack switches off package speed limits for most traffic, and a wrong mangle rule can break browsing for everyone.",
  },
  routes: { level: "high", text: "This changes routes. A wrong route can send traffic the wrong way and cut customers or the router off." },
  system: { level: "medium", text: "This changes logging, scheduled tasks and backups. A scheduled command runs on its own, again and again." },
  vpn: { level: "medium", text: "This turns VPN servers on or off and adds VPN logins. An open VPN server with a weak password is a way into your network." },
  queues: { level: "medium", text: "This adds or removes queue trees and PCQ types. Wrong values can slow traffic down." },
};

export function ApplyConfirm({ section, onCancel, onConfirm }: { section: string; onCancel: () => void; onConfirm: () => void }) {
  const [typed, setTyped] = useState("");
  const risk = RISK[section] ?? { level: "medium", text: "This sends changes to the router." };
  const high = risk.level === "high";
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div data-testid="rs-confirm" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <p className="flex items-center gap-2 text-base font-black text-[#991b1b]">
          <AlertTriangle size={20} className="text-[#dc2626]" /> {high ? "High-risk change" : "Send these settings to the router?"}
        </p>
        <p className="mt-3 rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#7f1d1d]">{risk.text}</p>
        <p className="mt-3 text-xs text-[#525252]">The router applies this on its next check-in. It cannot be undone with one click.</p>
        {high && (
          <label className="mt-4 block text-sm font-semibold text-[#1a1a1a]">
            Type <b>APPLY</b> to confirm
            <input
              data-testid="rs-confirm-type"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoFocus
              className="mt-1.5 w-full rounded-xl border border-[#d4d4d4] px-3 py-2.5 text-sm outline-none focus:border-[#dc2626]"
            />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" data-testid="rs-confirm-cancel" onClick={onCancel} className="rounded-xl border border-[#d4d4d4] px-4 py-2 text-sm font-semibold text-[#525252]">
            Cancel
          </button>
          <button
            type="button"
            data-testid="rs-confirm-ok"
            disabled={high && typed.trim().toUpperCase() !== "APPLY"}
            onClick={onConfirm}
            className="rounded-xl bg-[#dc2626] px-4 py-2 text-sm font-bold text-white hover:bg-[#b91c1c] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Yes, apply to the router
          </button>
        </div>
      </div>
    </div>
  );
}
