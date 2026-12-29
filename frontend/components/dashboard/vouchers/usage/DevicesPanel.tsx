"use client";

// The phones that used a voucher: what each calls itself, and what was measured of it. Nothing here is estimated
// except the distance, which is worked out from the signal and says so.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { runs, shareText, speedText, type SpeedLimit } from "@/components/dashboard/networkmap/flow";
import { Fact, SignalValue } from "@/components/dashboard/signal/VoucherSignal";
import { DISTANCE_TIP, DROP_TIP, aboutText, rangeText, timesText, type Distance } from "@/components/dashboard/signal/signalText";
import { dataText } from "@/lib/dataSize";
import { dateTimeText } from "@/lib/dates";

export type Device = {
  mac: string; ip: string | null; router: string | null; firstSeen: string; lastSeen: string;
  /** What it calls itself on the network, and what its browser says it is. */
  host?: string; model?: string;
  online?: boolean; bytes?: number | null;
  speed?: { down: number; up: number } | null;
  signal?: { now: number | null; avg: number; distance: Distance; drops: number } | null;
};

const NONE = <span className="font-normal text-muted">Not measured</span>;

/** Times the login page opened on a phone; `popUp`: the phone opened it by itself. */
export type Opened = { at: number; mac: string; popUp: boolean };
const plain = (mac: string) => mac.replace(/[^0-9a-f]/gi, "").toLowerCase();

export function DevicesPanel({ devices, limit, opened = [] }: { devices: Device[]; limit: SpeedLimit | null; opened?: Opened[] }) {
  return (
    <article className="mb-6 rounded-2xl border border-line bg-surface" data-testid="voucher-devices">
      <h3 className="flex items-center gap-1.5 border-b border-line px-5 py-3 text-lg font-bold text-ink">
        {devices.length === 1 ? "Device" : `Devices (${devices.length})`}
        <InfoTip label="Where this comes from">The router measures these about every half minute. Speed is what the phone uses at this moment, not the most it could get: a phone that is not loading anything shows none. The percentage is that speed against the download speed of the package. The name is the one the phone gives; some phones keep it to themselves.</InfoTip>
      </h3>
      {devices.length === 0 ? (
        <p className="px-5 py-8 text-sm text-muted">No devices recorded yet.</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {devices.map((d) => {
            const name = d.host || d.model;
            const page = opened.filter((o) => plain(o.mac) === plain(d.mac)).at(-1);
            const share = d.speed && limit ? shareText(d.speed, limit) : null;
            return (
              <li key={`${d.mac}|${d.ip}`} className="px-5 py-4" data-testid="voucher-device">
                <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-bold text-ink" data-testid="device-name">{name || "Name not known"}</span>
                  {d.host && d.model && d.host !== d.model && <span className="text-sm text-ink-2">{d.model}</span>}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${d.online ? "is-on-chip" : "is-off-chip"}`}>{d.online ? "Online" : "Offline"}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted"><span className="font-mono">{d.mac || "unknown"}</span>{d.ip && <> · <span className="font-mono">{d.ip}</span></>}{d.router && <> · {d.router}</>} · first seen {dateTimeText(d.firstSeen)}{!d.online && <> · last seen {dateTimeText(d.lastSeen)}</>}</p>
                {page && <p className="mt-0.5 text-xs text-muted" data-testid="login-opened">Login page last opened {dateTimeText(page.at)}, {page.popUp ? "by itself" : "in the browser"}</p>}
                <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
                  <Fact label="Data used" value={d.bytes == null ? NONE : dataText(d.bytes)} />
                  <Fact label="Speed now" value={!d.online ? "Offline" : !d.speed ? NONE : runs(d.speed) ? speedText(d.speed.down) : "Nothing right now"} sub={d.online && d.speed && runs(d.speed) ? `${speedText(d.speed.up)} up${share ? ` · ${share}` : ""}` : undefined} />
                  <Fact label="Speed allowed" value={!limit ? NONE : limit.down > 0 ? `${limit.down} Mbps` : "No limit"} sub={limit ? (limit.slowed ? "Slowed down: its data is used up" : "Not slowed down") : undefined} />
                  <Fact label={d.signal && d.signal.now === null ? "Signal, on average" : "Signal"} value={d.signal ? <SignalValue dbm={d.signal.now ?? d.signal.avg} /> : NONE} />
                  <Fact label={<>Distance <InfoTip label="How distance is found">{DISTANCE_TIP}</InfoTip></>} value={d.signal ? aboutText(d.signal.distance) : NONE} sub={d.signal ? rangeText(d.signal.distance) : undefined} />
                  <Fact label={<>Lost connections <InfoTip label="What counts" align="right">{DROP_TIP}</InfoTip></>} value={d.signal ? timesText(d.signal.drops) : NONE} />
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
