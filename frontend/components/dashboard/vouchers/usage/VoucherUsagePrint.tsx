"use client";

// Everything about how one voucher was used, on one sheet: to show a customer who asks where the time or data went.

import { useEffect, useState, type CSSProperties } from "react";
import { dataText } from "@/lib/dataSize";
import { dateTimeText } from "@/lib/dates";
import { aboutText } from "@/components/dashboard/signal/signalText";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { packageLimitText } from "@/components/dashboard/packages/duration";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { OneSheets, SheetFigures, SheetPart, SheetShare, SheetTable, SheetTop } from "../OneSheet";
import { FactTable } from "../printSheets";
import { changeName } from "./HistoryPanel";
import { duration } from "./time";
import { inBackground, SITE_KIND, type Spell, type UsageData } from "./usageData";

const ON = "#16a34a", OFF = "#ef4444";
const ms = (iso: string) => Date.parse(iso);
const endOf = (s: Spell, now: number) => (s.online ? now : ms(s.off ?? s.lastSeen));
const secondsOf = (s: Spell, now: number) => Math.max(0, Math.round((endOf(s, now) - ms(s.on)) / 1000));
/** As many as there is room for; what is left out is said. */
const TIMES = 36, SITES = 14, DAYS = 14, CHANGES = 10;

type Time = { on: number; end: number; online: boolean; seconds: number; bytes: number | null; router: string };
/** Each time online: as the router reported it, else from the cloud login's own list. */
function timesOf(data: UsageData, now: number): Time[] {
  if (data.timeline?.length) return data.timeline.map((s) => ({ on: ms(s.on), end: endOf(s, now), online: s.online, seconds: secondsOf(s, now), bytes: s.bytes, router: s.router }));
  return data.sessions.map((s) => ({ on: ms(s.startedAt), end: s.online ? now : ms(s.endedAt ?? s.lastUpdate), online: s.online, seconds: s.seconds, bytes: s.down + s.up, router: s.router })).sort((a, b) => a.on - b.on);
}

function Bar({ times, from, to }: { times: Time[]; from: number; to: number }) {
  const exact: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };
  const pct = (t: number) => ((Math.min(Math.max(t, from), to) - from) / Math.max(1, to - from)) * 100;
  return (
    <>
      <div style={{ ...exact, position: "relative", height: "5mm", background: OFF, overflow: "hidden" }}>
        {times.map((t, i) => <div key={i} style={{ ...exact, position: "absolute", top: 0, bottom: 0, left: `${pct(t.on)}%`, width: `max(1px, ${pct(t.end) - pct(t.on)}%)`, background: ON }} />)}
      </div>
      <p style={{ margin: "0.5mm 0 0", display: "flex", justifyContent: "space-between", fontSize: "9.5px", color: "#555" }}><span>{dateTimeText(from)}</span><span>Green: online. Red: not online.</span><span>{dateTimeText(to)}</span></p>
    </>
  );
}

function UsageSheet({ data }: { data: UsageData }) {
  const { branding, packages } = useDashboard();
  const now = data.now ?? 0;
  const v = data.voucher;
  const pkg = packages.find((p) => p.name === v?.packageName);
  const times = timesOf(data, now);
  const online = data.balance?.online ?? times.reduce((n, t) => n + t.seconds, 0);
  const used = data.totals.down + data.totals.up;
  const ends = v?.expiresAt ? ms(v.expiresAt) : null;
  const on = times.some((t) => t.online);
  const last = times.at(-1);
  const visited = data.sites.filter((s) => !inBackground(s)).sort((a, b) => b.total - a.total);
  const own = data.sites.filter(inBackground).reduce((n, s) => n + s.total, 0);
  const addedTo = data.joined && data.joined.holder.toLowerCase() !== data.code.toLowerCase() ? data.joined.holder : null;

  const byDay = new Map<string, { seconds: number; bytes: number; known: boolean; times: number }>();
  for (const t of times) {
    const key = new Date(t.on).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    const d = byDay.get(key) ?? { seconds: 0, bytes: 0, known: false, times: 0 };
    byDay.set(key, { seconds: d.seconds + t.seconds, bytes: d.bytes + (t.bytes ?? 0), known: d.known || t.bytes !== null, times: d.times + 1 });
  }
  const days = [...byDay];

  const facts: [string, string][] = [
    ["Package", v ? `${v.packageName}${pkg ? ` (${packageLimitText(pkg)})` : ""}` : ""],
    ["Price", v?.price ? localizeAmountString(v.price) : ""],
    ["Status", addedTo ? `Used, added to ${addedTo}` : `${v?.status ?? "Not in the list"}${on ? ", online now" : ""}`],
    ["First login", v?.firstUsedAt ? `${dateTimeText(v.firstUsedAt)}${v.firstRouter ? ` on ${v.firstRouter}` : ""}` : "Not used yet"],
    ["Last online", on ? "Now" : last ? dateTimeText(last.end) : ""],
    [ends !== null && ends <= now ? "Ended" : "Ends", ends !== null ? dateTimeText(ends) : v?.limitBy === "data" ? "When its data is used" : ""],
  ];
  const b = data.balance;
  const history = data.history ?? [];
  const cut = Math.max(0, times.length - TIMES);
  const listed = times.slice(cut).map((t, i) => ({ ...t, n: cut + i + 1 }));
  const half = Math.ceil(listed.length / 2);
  const side = (list: typeof listed) => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <SheetTable heads={["", "From", "To", "For", "Data"]} right={[4]} rows={list.map((t) => [t.n, dateTimeText(t.on), t.online ? "Online now" : dateTimeText(t.end), duration(t.seconds), t.bytes === null ? "—" : dataText(t.bytes)])} />
    </div>
  );

  return (
    <>
      <SheetTop over={branding.businessName} title={<>Voucher {data.code}</>} right={<>Usage summary<br />Printed {dateTimeText(now)}</>} />
      <SheetFigures items={[
        { label: "Time online", value: online ? duration(online) : "None recorded", note: `${times.length} time${times.length === 1 ? "" : "s"}` },
        { label: "Data used", value: dataText(used), note: `${dataText(data.totals.down)} down, ${dataText(data.totals.up)} up` },
        { label: "Time left", value: v?.limitBy === "data" ? "No time limit" : b?.time ? (b.time.left > 0 ? duration(b.time.left) : "None") : ends !== null ? (ends > now ? duration((ends - now) / 1000) : "None") : "—" },
        { label: "Data left", value: b?.data.given != null ? dataText(b.data.left ?? 0) : "No data limit" },
      ]} />
      <SheetPart title="The voucher"><FactTable size={11} rows={facts.filter(([, x]) => x)} /></SheetPart>
      {b && v?.firstUsedAt && (b.time || b.data.given !== null) && (
        <SheetPart title="Where the time and data went" note="lost is what ran out while the customer was not online">
          <div style={{ display: "flex", gap: "8mm" }}>
            {b.time && (b.online !== null
              ? <SheetShare name="Time" given={b.time.given} text={duration} parts={[{ label: "Used", value: b.time.used, color: ON }, { label: "Lost", value: b.time.lost, color: OFF }, { label: "Left", value: b.time.left, color: "#ddd" }]} />
              : <p style={{ flex: 1, margin: 0 }}><b>Time</b> given {duration(b.time.given)}. When the customer was online was not recorded.</p>)}
            {b.data.given !== null && <SheetShare name="Data" given={b.data.given} text={dataText} parts={[{ label: "Used", value: Math.min(b.data.used, b.data.given), color: ON }, { label: "Lost", value: b.data.lost, color: OFF }, { label: "Left", value: b.data.left ?? 0, color: "#ddd" }]} />}
          </div>
        </SheetPart>
      )}
      {history.length > 1 && (
        <SheetPart title="Original and what was added" note={history.length > CHANGES ? `the last ${CHANGES} of ${history.length}` : undefined}>
          <SheetTable heads={["What", "When", "Time given", "Data given", "Until"]} rows={history.slice(-CHANGES).map((r) => [`${changeName(r.kind, r.auto)}${r.code ? ` ${r.code}` : ""}`, `${r.at ? dateTimeText(r.at) : "—"}${r.by ? `, by ${r.by}` : ""}`, r.time ? duration(r.time.given) : "—", r.data ? dataText(r.data.given) : "—", r.to ? dateTimeText(r.to) : "—"])} />
        </SheetPart>
      )}
      {addedTo ? <p style={{ margin: 0 }}>Its time and data were added to voucher <b>{addedTo}</b>. The times online are on that voucher.</p> : times.length > 0 && (
        <>
          <SheetPart title="When it was online"><Bar times={times} from={times[0].on} to={Math.max(last!.end, ends !== null ? Math.min(ends, now) : now)} /></SheetPart>
          {days.length > 1 && <SheetPart title="Day by day" note={days.length > DAYS ? `the last ${DAYS} of ${days.length} days it was online` : undefined}><SheetTable heads={["Day it signed in", "Times online", "Time online", "Data used"]} right={[1, 3]} rows={days.slice(-DAYS).map(([day, d]) => [day, d.times, duration(d.seconds), d.known ? dataText(d.bytes) : "—"])} /></SheetPart>}
          <SheetPart title="Each time online" note={cut ? `the last ${TIMES} of ${times.length}; the ${cut} before are in the totals` : undefined}>
            <div style={{ display: "flex", gap: "6mm" }}>{side(listed.length > 8 ? listed.slice(0, half) : listed)}{listed.length > 8 && side(listed.slice(half))}</div>
          </SheetPart>
        </>
      )}
      {data.devices.length > 0 && (
        <SheetPart title={data.devices.length === 1 ? "The phone" : `${data.devices.length} phones`}>
          <SheetTable heads={["Name", "Address", "First seen", "Last seen", "Data", "Distance"]} right={[4]} rows={data.devices.slice(0, 6).map((d) => [d.host || d.model || "Name not known", d.mac, dateTimeText(d.firstSeen), dateTimeText(d.lastSeen), d.bytes == null ? "—" : dataText(d.bytes), d.signal ? aboutText(d.signal.distance) : "—"])} />
        </SheetPart>
      )}
      {(visited.length > 0 || own > 0) && (
        <SheetPart title="What the data went on" note={visited.length > SITES ? `the biggest ${SITES} of ${visited.length} sites` : undefined}>
          {visited.length > 0 && <SheetTable heads={["Site", "Kind", "Time on it", "Last visit", "Data"]} right={[4]} rows={visited.slice(0, SITES).map((s) => [s.site, SITE_KIND[s.kind] ?? s.kind, duration(s.minutes * 60), dateTimeText(s.lastSeen), dataText(s.total)])} />}
          {own > 0 && <p style={{ margin: "1mm 0 0" }}>About <b>{dataText(own)}</b> was used by the phone itself: app updates, messages, backups and checks.</p>}
        </SheetPart>
      )}
    </>
  );
}

export function VoucherUsagePrint({ code, onClose }: { code: string; onClose: () => void }) {
  const [data, setData] = useState<UsageData | string | undefined>();
  useEffect(() => {
    let alive = true;
    void fetch(`/api/reports/voucher-usage?code=${encodeURIComponent(code)}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as UsageData) : "Could not load this voucher. Try again."))
      .catch(() => "Could not load this voucher. Check your internet and try again.")
      .then((got) => { if (alive) setData(typeof got === "object" && !got.found ? "No usage was recorded for this voucher." : typeof got === "object" ? { ...got, now: got.now ?? Date.now() } : got); });
    return () => { alive = false; };
  }, [code]);
  return <OneSheets title={`Usage of voucher ${code}`} name={`Voucher ${code} usage`} sheets={typeof data === "object" ? [{ key: code, body: <UsageSheet data={data} /> }] : data} onClose={onClose} />;
}
