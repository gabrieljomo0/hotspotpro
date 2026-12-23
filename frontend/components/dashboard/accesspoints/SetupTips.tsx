"use client";

// Short advice for one access point: what its maker's own guides say to set, then where to put it.
// Checked against the makers' help pages in December 2026; menus differ between models, so no exact paths unless published.

import { ChevronRight } from "lucide-react";

const ROUTER_MODE = "Set it to Access Point mode, not Router mode. In Router mode it gives out its own addresses, so customers are not counted one by one.";
const TIPS: { is: RegExp; name: string; tips: string[] }[] = [
  { is: /cudy/i, name: "Cudy", tips: [
    "In Quick Setup choose Wireless Access Point. In Router mode everyone on it counts as one device.",
    "After that 192.168.10.1 no longer opens it. Use the IP address shown on your map.",
    "There is no guest network in this mode. Leave its own login page off: customers get yours.",
  ] },
  { is: /omada|\beap\s?\d|tp-?link/i, name: "TP-Link", tips: [
    "Omada (EAP) models are access points already. A TP-Link home router must be set to Access Point mode.",
    "2.4 GHz: 20 MHz width, on channel 1, 6 or 11. Give access points near each other different channels.",
    "If the signal comes and goes, lower the transmit power a little instead of raising it.",
    "Leave the Omada portal off on this Wi-Fi: customers get your login page from the MikroTik.",
  ] },
  { is: /ubiquiti|unifi|\buap\b/i, name: "UniFi", tips: [
    "2.4 GHz: 20 MHz width, on channel 1, 6 or 11. 5 GHz: 40 MHz is a good balance.",
    "Leave transmit power on Auto. If the signal is still weak, add an access point.",
    "Leave Minimum RSSI off unless many access points are close together: a wrong value throws customers off.",
    "Leave the Hotspot portal off on this Wi-Fi: customers get your login page from the MikroTik.",
  ] },
  { is: /ruijie|reyee|\brap\d/i, name: "Ruijie Reyee", tips: [
    "Reyee access points start in AP mode. Keep it there: in Router mode it gives out its own addresses.",
    "Many models open at 10.44.77.254 for setup.",
    "Leave its own login page off when it is behind a MikroTik: customers get yours.",
  ] },
  { is: /grandstream|\bgwn/i, name: "Grandstream", tips: [
    "Set the channel to Auto: it picks the least busy one each time it starts.",
    "Use a narrower channel width for better reach, and only as much power as the area needs.",
    "Point its front at the area to cover, not at a wall or a tree.",
  ] },
  { is: /mercusys/i, name: "Mercusys", tips: [
    "Set it to Access Point Mode (System, Operation Mode).",
    "No such choice on your model? Switch off its DHCP server and plug your cable into a LAN port, not WAN.",
  ] },
  { is: /mikrotik|routeros|\bcap\b|\bwap\b/i, name: "MikroTik", tips: [
    "Put its Wi-Fi and cable ports in one bridge, with no DHCP server and no hotspot on it. The main router does both.",
    "Copy the command shown on the map into it once, and the map shows exactly who is on it.",
  ] },
];
const ANY = [
  "2.4 GHz: 20 MHz width, on channel 1, 6 or 11. Neighbouring access points should not share a channel.",
  "Put it high and in the open, near the customers, away from metal and thick walls.",
];

export function SetupTips({ about }: { about: string }) {
  const maker = TIPS.find((t) => t.is.test(about));
  const own = maker?.tips ?? [ROUTER_MODE];
  const tips = [...own, ...ANY.filter((t) => !(t.startsWith("2.4") && own.some((o) => o.startsWith("2.4"))) && !(maker?.name === "Grandstream" && t.startsWith("2.4")))];
  return (
    <details className="group rounded-xl bg-soft/60 px-3 py-2.5" data-testid="setup-tips">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight size={15} className="text-faint transition group-open:rotate-90" /> Setup tips{maker ? ` for ${maker.name}` : ""}
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-9 text-sm text-ink-2">
        {tips.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </details>
  );
}
