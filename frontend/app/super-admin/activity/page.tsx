"use client";

import { useState } from "react";

import { PeriodPicker, newPeriod, parseWhen, selBounds, selLabel, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";

import { Badge, Card, Loading, Table, Td, useApi, when } from "../ui";

type Entry = { id: string; at: string; type: string; text: string; actor?: string | null; ip?: string | null; tenantId?: string | null };
type Evt = { id: string; source: string; receivedAt: string; verified: boolean; business: string | null; body: unknown };
type Sms = { id: string; business: string; to: string; text: string; gateway: string; status: string; detail: string; createdAt: string };

export default function ActivityPage() {
  const [tab, setTab] = useState<"log" | "webhooks" | "sms">("log");
  const log = useApi<{ entries: Entry[] }>("/api/super/activity?limit=1000");
  const events = useApi<{ events: Evt[] }>("/api/super/events?limit=1000");
  const sms = useApi<{ sms: Sms[] }>("/api/super/sms?limit=1000");
  // One period for all three lists (this week to start).
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("week"));
  const [nowMs] = useState(() => Date.now());
  const range = selBounds(period, nowMs, 0);
  const inP = (s: string) => within(parseWhen(s), range.start, range.end, period.id === "all");
  const entries = (log.data?.entries ?? []).filter((e) => inP(e.at));
  const evts = (events.data?.events ?? []).filter((e) => inP(e.receivedAt));
  const texts = (sms.data?.sms ?? []).filter((m) => inP(m.createdAt));
  const label = selLabel(period, nowMs);
  const tabs = [["log", "Activity log"], ["webhooks", "Webhook callbacks"], ["sms", "SMS sent"]] as const;
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Activity</h1>
      <p className="mb-6 text-sm text-muted">What the platform and its businesses have been doing: sign-ups and sign-ins, super admin actions, payment callbacks and SMS.</p>
      <div className="mb-4 flex gap-2">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`rounded-lg px-4 py-2 text-sm font-bold ${tab === key ? "bg-primary text-on-primary" : "border border-line-strong bg-surface text-ink-2 hover:bg-soft"}`}>{label}</button>
        ))}
      </div>
      <div className="mb-4">
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="start" testId="super-activity-period" />
        <p className="mt-2 text-xs text-faint">Shows {label}, from the latest 1,000 of each kind.</p>
      </div>

      {tab === "log" && (log.data ? (
        <Card>
          <Table head={["When", "Type", "What happened", "By", "From"]} empty={entries.length ? undefined : "Nothing in this period."}>
            {entries.map((e) => (
              <tr key={e.id}><Td className="whitespace-nowrap">{when(e.at)}</Td><Td><Badge tone={e.type.includes("suspend") || e.type === "deleted" || e.type.includes("blocked") ? "red" : e.type === "signup" ? "green" : "blue"}>{e.type}</Badge></Td><Td>{e.text}</Td><Td>{e.actor ?? "—"}</Td><Td className="font-mono text-xs">{e.ip ?? "—"}</Td></tr>
            ))}
          </Table>
        </Card>
      ) : <Loading error={log.error} />)}

      {tab === "webhooks" && (events.data ? (
        <Card>
          <Table head={["Received", "Source", "Business", "Verified", "Body"]} empty={evts.length ? undefined : "No callbacks in this period."}>
            {evts.map((e) => (
              <tr key={e.id}><Td className="whitespace-nowrap">{when(e.receivedAt)}</Td><Td>{e.source}</Td><Td>{e.business ?? "—"}</Td><Td><Badge tone={e.verified ? "green" : "amber"}>{e.verified ? "yes" : "no"}</Badge></Td><Td className="max-w-md truncate font-mono text-xs">{JSON.stringify(e.body)}</Td></tr>
            ))}
          </Table>
        </Card>
      ) : <Loading error={events.error} />)}

      {tab === "sms" && (sms.data ? (
        <Card>
          <Table head={["When", "Business", "To", "Message", "Status"]} empty={texts.length ? undefined : "No SMS in this period."}>
            {texts.map((m) => (
              <tr key={m.id}><Td className="whitespace-nowrap">{when(m.createdAt)}</Td><Td>{m.business}</Td><Td>{m.to}</Td><Td className="max-w-md truncate">{m.text}</Td><Td><Badge tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "grey"}>{m.status}</Badge></Td></tr>
            ))}
          </Table>
        </Card>
      ) : <Loading error={sms.error} />)}
    </>
  );
}
