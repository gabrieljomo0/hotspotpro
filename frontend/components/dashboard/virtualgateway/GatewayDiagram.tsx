"use client";

// The Virtual Gateway drawn as a box with ports, and each plugged-in device (access point or router,
// any brand) cabled to it. Every light comes from real data:
//   gateway PWR  - on (HotspotPro's server answers this page)
//   gateway AUTH - on when the RADIUS login server is switched on, off when it is not
//   gateway ACT  - blinks when a customer used the gateway in the last 30 minutes
//   device light - blinks green: serving (a login or data in the last 15 minutes); steady amber: worked
//                  before, quiet now; grey: no customer has come through it yet
// A spare port with a "+" is where the next device is plugged in.

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { VG_BRANDS, deviceState, gatewayActivity, type DeviceState, type VgDevice } from "./virtualGateway";

const SLOT = 168; // width per device column
const LIGHT: Record<DeviceState, string> = { serving: "#22c55e", quiet: "#f59e0b", waiting: "#94a3b8" };

function ApIcon({ x, y, color, blink }: { x: number; y: number; color: string; blink: boolean }) {
  // A ceiling access point seen from below: a disc with a status ring.
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={6} rx={34} ry={8} fill="rgba(15,23,42,0.08)" />
      <circle cx={0} cy={0} r={30} fill="#f8fafc" stroke="#cbd5e1" strokeWidth={1.5} />
      <circle cx={0} cy={0} r={21} fill="none" stroke="#e2e8f0" strokeWidth={1.5} />
      <circle cx={0} cy={0} r={5} fill={color} className={blink ? "vg-blink" : undefined} />
      {/* WiFi waves above */}
      <g stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" opacity={blink ? 1 : 0.45} className={blink ? "vg-wave" : undefined}>
        <path d="M -14 -40 Q 0 -52 14 -40" />
        <path d="M -22 -46 Q 0 -64 22 -46" />
      </g>
    </g>
  );
}

function RouterIcon({ x, y, color, blink }: { x: number; y: number; color: string; blink: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={22} rx={44} ry={6} fill="rgba(15,23,42,0.08)" />
      <line x1={-26} y1={-10} x2={-34} y2={-40} stroke="#64748b" strokeWidth={3} strokeLinecap="round" />
      <line x1={26} y1={-10} x2={34} y2={-40} stroke="#64748b" strokeWidth={3} strokeLinecap="round" />
      <rect x={-42} y={-12} width={84} height={30} rx={7} fill="#f8fafc" stroke="#cbd5e1" strokeWidth={1.5} />
      {[-24, -12, 0, 12].map((dx, i) => (
        <circle key={dx} cx={dx} cy={3} r={3.2} fill={i === 0 ? color : "#e2e8f0"} className={i === 0 && blink ? "vg-blink" : undefined} />
      ))}
      <rect x={20} y={-1} width={14} height={8} rx={2} fill="#e2e8f0" />
    </g>
  );
}

export function GatewayDiagram({
  gateway,
  devices,
  radiusOn,
  onAdd,
  onOpen,
}: {
  gateway: RouterInfo;
  devices: VgDevice[];
  radiusOn: boolean | null;
  onAdd: () => void;
  onOpen: (id: string) => void;
}) {
  const act = gatewayActivity(gateway);
  const cols = devices.length + 1; // + one spare port
  const width = Math.max(cols * SLOT, 560);
  const left = (width - cols * SLOT) / 2;
  const cx = width / 2;
  const boxW = Math.min(Math.max(cols * 34 + 210, 340), width - 40);
  const boxX = cx - boxW / 2;
  const boxY = 24;
  const boxH = 92;
  const portsY = boxY + boxH - 22;
  const portStart = boxX + 190;
  const portGap = Math.min(34, (boxW - 210) / Math.max(cols, 1));
  const devY = 300;
  // Each cable turns at its own height (outer ones higher), so no two cables run on top of each other.
  const reach = Array.from({ length: cols }, (_, i) => Math.abs(left + i * SLOT + SLOT / 2 - (portStart + i * portGap + 8)));
  const maxReach = Math.max(...reach, 1);
  const busAt = (i: number) => 150 + Math.round(52 * (1 - reach[i] / maxReach));

  const leds: { label: string; color: string; blink?: boolean }[] = [
    { label: "PWR", color: "#22c55e" },
    { label: "AUTH", color: radiusOn === false ? "#ef4444" : radiusOn ? "#22c55e" : "#94a3b8" },
    { label: "ACT", color: act.active ? "#22c55e" : "#94a3b8", blink: act.active },
  ];

  return (
    <div className="overflow-x-auto" data-testid="vg-diagram">
      <svg viewBox={`0 0 ${width} 400`} style={{ width: "100%", minWidth: Math.min(width, 560) }} role="img" aria-label={`${gateway.name}: ${devices.length} device${devices.length === 1 ? "" : "s"} plugged in`} className="mx-auto block">
        <style>{`
          .vg-blink { animation: vgBlink 1.1s steps(2, jump-none) infinite; }
          .vg-wave { animation: vgWave 1.8s ease-in-out infinite; }
          .vg-flow { stroke-dasharray: 6 8; animation: vgFlow 0.9s linear infinite; }
          @keyframes vgBlink { 0% { opacity: 1 } 50% { opacity: 0.25 } 100% { opacity: 1 } }
          @keyframes vgWave { 0%,100% { opacity: 1 } 50% { opacity: 0.35 } }
          @keyframes vgFlow { to { stroke-dashoffset: -14 } }
          @media (prefers-reduced-motion: reduce) { .vg-blink, .vg-wave, .vg-flow { animation: none } }
        `}</style>

        {/* Cables: gateway port → bus → device */}
        {Array.from({ length: cols }, (_, i) => {
          const d = devices[i];
          const px = portStart + i * portGap + 8;
          const dx = left + i * SLOT + SLOT / 2;
          const st = d ? deviceState(gateway, d.macAddress).state : null;
          const color = st ? (st === "serving" ? "#22c55e" : "#94a3b8") : "#cbd5e1";
          const busY = busAt(i);
          const bend = Math.min(14, Math.abs(dx - px) / 2);
          const dir = dx >= px ? 1 : -1;
          const path =
            Math.abs(dx - px) < 2
              ? `M ${px} ${portsY + 10} L ${dx} ${devY - 46}`
              : `M ${px} ${portsY + 10} L ${px} ${busY - bend} Q ${px} ${busY} ${px + dir * bend} ${busY} L ${dx - dir * bend} ${busY} Q ${dx} ${busY} ${dx} ${busY + bend} L ${dx} ${devY - 46}`;
          return (
            <g key={d?.id ?? "spare"}>
              <path d={path} fill="none" stroke={color} strokeWidth={d ? 2.5 : 2} strokeDasharray={d ? undefined : "4 6"} opacity={d ? 0.9 : 0.8} />
              {st === "serving" && <path d={path} fill="none" stroke="#bbf7d0" strokeWidth={2.5} className="vg-flow" />}
            </g>
          );
        })}

        {/* The gateway box */}
        <rect x={boxX} y={boxY + 8} width={boxW} height={boxH} rx={16} fill="rgba(15,23,42,0.10)" />
        <rect x={boxX} y={boxY} width={boxW} height={boxH} rx={16} fill="#0f172a" />
        <rect x={boxX + 1} y={boxY + 1} width={boxW - 2} height={18} rx={15} fill="#1e293b" />
        {/* cloud mark */}
        <path
          transform={`translate(${boxX + 22} ${boxY + 30})`}
          d="M8 22h20a8 8 0 0 0 0-16 11 11 0 0 0-21-2A7 7 0 0 0 8 22z"
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={2}
        />
        <text x={boxX + 62} y={boxY + 44} fill="#f8fafc" fontSize={14} fontWeight={800}>Virtual Gateway</text>
        <text x={boxX + 62} y={boxY + 62} fill="#94a3b8" fontSize={11}>{gateway.name.length > 22 ? `${gateway.name.slice(0, 21)}…` : gateway.name}</text>
        {leds.map((l, i) => (
          <g key={l.label} transform={`translate(${boxX + 26 + i * 44} ${boxY + 80})`}>
            <circle cx={0} cy={0} r={4} fill={l.color} className={l.blink ? "vg-blink" : undefined} />
            <text x={8} y={3.5} fill="#94a3b8" fontSize={8} fontWeight={700}>{l.label}</text>
          </g>
        ))}
        {/* ports */}
        {Array.from({ length: cols }, (_, i) => {
          const d = devices[i];
          const st = d ? deviceState(gateway, d.macAddress).state : null;
          const x = portStart + i * portGap;
          return (
            <g key={`p${i}`}>
              <rect x={x} y={portsY} width={16} height={12} rx={2} fill="#334155" stroke="#475569" />
              <circle cx={x + 4} cy={portsY - 5} r={2.2} fill={st ? LIGHT[st] : "#334155"} className={st === "serving" ? "vg-blink" : undefined} />
              <circle cx={x + 12} cy={portsY - 5} r={2.2} fill={d ? "#22c55e" : "#334155"} />
            </g>
          );
        })}

        {/* Devices */}
        {devices.map((d, i) => {
          const { state } = deviceState(gateway, d.macAddress);
          const x = left + i * SLOT + SLOT / 2;
          const color = LIGHT[state];
          const blink = state === "serving";
          return (
            <g key={d.id} role="button" tabIndex={0} onClick={() => onOpen(d.id)} onKeyDown={(e) => e.key === "Enter" && onOpen(d.id)} style={{ cursor: "pointer" }} data-testid="vg-device">
              <rect x={x - SLOT / 2 + 8} y={devY - 74} width={SLOT - 16} height={168} rx={14} fill="transparent" />
              {d.kind === "router" ? <RouterIcon x={x} y={devY} color={color} blink={blink} /> : <ApIcon x={x} y={devY} color={color} blink={blink} />}
              <text x={x} y={devY + 52} textAnchor="middle" fontSize={12} fontWeight={700} fill="currentColor">
                {d.name.length > 18 ? `${d.name.slice(0, 17)}…` : d.name}
              </text>
              <text x={x} y={devY + 68} textAnchor="middle" fontSize={10} fill="#64748b">
                {VG_BRANDS[d.brand]?.label ?? "Other brand"} · {d.kind === "router" ? "Router" : "AP"}
              </text>
              <text x={x} y={devY + 84} textAnchor="middle" fontSize={10} fontWeight={700} fill={state === "serving" ? "#16a34a" : state === "quiet" ? "#b45309" : "#64748b"}>
                {state === "serving" ? "Serving" : state === "quiet" ? "Quiet" : "Waiting"}
              </text>
            </g>
          );
        })}

        {/* Spare port */}
        {(() => {
          const x = left + devices.length * SLOT + SLOT / 2;
          return (
            <g role="button" tabIndex={0} onClick={onAdd} onKeyDown={(e) => e.key === "Enter" && onAdd()} style={{ cursor: "pointer" }} data-testid="vg-plug">
              <circle cx={x} cy={devY} r={30} fill="none" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 5" />
              <path d={`M ${x - 9} ${devY} H ${x + 9} M ${x} ${devY - 9} V ${devY + 9}`} stroke="#64748b" strokeWidth={2.5} strokeLinecap="round" />
              <text x={x} y={devY + 52} textAnchor="middle" fontSize={12} fontWeight={700} fill="#64748b">Plug in a device</text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}
