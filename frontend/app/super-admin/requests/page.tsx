"use client";

// Super admin → Requests: one list of everything waiting on the super admin, with the button that settles it.

import Link from "next/link";
import { useState } from "react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { newPeriod, selBounds, selLabel, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

import { DateBar } from "../DateBar";
import { Badge, Card, ContactLinks, Loading, PageInfo, Table, Td, api, dangerButton, primaryButton, quietButton, useApi, when, type Owner } from "../ui";

export type RequestItem = {
  key: string; kind: "withdrawal" | "order" | "estimate" | "installer" | "isp" | "gateway"; id: string; reference?: string;
  at: string; from: string; tenantId?: string; contact: { name: string; phone: string; whatsapp: string; email: string };
  what: string; detail: string; amount: number | null; currency?: string; waiting: boolean; state: string;
};
export type Requests = { items?: RequestItem[] };

const KINDS: { id: RequestItem["kind"]; label: string; page: string; open: string }[] = [
  { id: "order", label: "Shop orders", page: "/super-admin/shop", open: "Open order" },
  { id: "estimate", label: "Hotspot setups", page: "/super-admin/hotspot-plans", open: "Open invoice" },
  { id: "withdrawal", label: "Withdrawals", page: "/super-admin/referrals", open: "Open referrals" },
  { id: "isp", label: "ISP bills", page: "/super-admin/isp", open: "Open ISP bills" },
  { id: "installer", label: "Installers", page: "/super-admin/installers", open: "Open application" },
  { id: "gateway", label: "Payment gateways", page: "", open: "" },
];
/** The page for one request. An order or an invoice opens that person's own one. */
function pageFor(r: RequestItem, page: string) {
  if (r.kind === "estimate") return `${page}?invoice=${encodeURIComponent(r.id)}`;
  if (r.kind === "order") return `${page}?order=${encodeURIComponent(r.what.split(" · ").pop()!)}`;
  return page;
}
const chip = (on: boolean) => `rounded-full border px-3.5 py-1.5 text-sm font-semibold ${on ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"}`;

export default function RequestsPage() {
  const { data, error, reload } = useApi<Requests>("/api/super/requests", 30000);
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const [show, setShow] = useState<"waiting" | "done">("waiting");
  const [kind, setKind] = useState<RequestItem["kind"] | "">("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  usePlatformCurrency(); // re-render once the platform currency is known
  if (!data) return <Loading error={error} />;

  const all = data.items ?? [];
  const range = selBounds(period, nowMs, 0);
  // "All time" also counts what came in since the page was opened.
  const dated = all.filter((r) => period.id === "all" || within(Date.parse(r.at), range.start, range.end, false));
  const inTab = dated.filter((r) => r.waiting === (show === "waiting"));
  const rows = inTab.filter((r) => !kind || r.kind === kind);
  const elsewhere = all.filter((r) => r.waiting).length - dated.filter((r) => r.waiting).length;

  async function run(r: RequestItem, url: string, method: "PATCH" | "POST", body: unknown, done: string) {
    setBusy(r.key);
    setMsg(null);
    try {
      await api(url, { method, body: JSON.stringify(body) });
      setMsg({ ok: true, text: done });
      await reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }
  const tick = (r: RequestItem, handled: boolean) => run(r, "/api/super/requests", "PATCH", { key: r.key, handled }, handled ? "Done. It is under Done now." : "Back on the waiting list.");

  function actions(r: RequestItem) {
    const main = (label: string, onClick: () => void) => <button type="button" disabled={!!busy} onClick={onClick} className={primaryButton} data-testid="request-main">{label}</button>;
    const no = (label: string, onClick: () => void) => <button type="button" disabled={!!busy} onClick={onClick} className={dangerButton}>{label}</button>;
    if (!r.waiting) return (r.kind === "gateway" || r.kind === "estimate") && r.state === "Done" ? <button type="button" disabled={!!busy} onClick={() => void tick(r, false)} className={quietButton}>Reopen</button> : null;
    const cash = platformMoney(r.amount ?? 0);
    switch (r.kind) {
      case "withdrawal": return <>
        {main("I sent it", async () => { if (await askConfirm(`Have you sent ${cash} to ${r.from}? This cannot be changed back.`, "Yes, I sent it")) void run(r, "/api/super/referrals", "PATCH", { tenantId: r.tenantId, id: r.id, status: "paid" }, `Marked as paid to ${r.from}.`); })}
        {no("Reject", () => { const note = window.prompt("Why is it rejected? (the owner sees this)"); if (note !== null) void run(r, "/api/super/referrals", "PATCH", { tenantId: r.tenantId, id: r.id, status: "rejected", note }, "Rejected."); })}
      </>;
      case "order": return main("Confirm order", () => void run(r, "/api/super/shop", "POST", { action: "status", id: r.id, status: "confirmed" }, "Order confirmed. Send it out and mark it delivered on the Shop page."));
      case "estimate": return main("I contacted them", () => void tick(r, true));
      case "installer": return <>
        {main("Approve", () => void run(r, "/api/super/installer-apps", "POST", { action: "approve", id: r.id }, `${r.from} is now listed as a certified installer.`))}
        {no("Reject", async () => { if (await askConfirm(`Reject ${r.from}? They are not listed as a certified installer.`, "Reject")) void run(r, "/api/super/installer-apps", "POST", { action: "reject", id: r.id }, "Rejected."); })}
      </>;
      case "isp": return main("I paid the bill", async () => { if (await askConfirm(`Have you paid ${cash} to the provider for ${r.from}? They get an SMS that it is paid.`, "Yes, I paid it")) void run(r, "/api/super/isp", "POST", { action: "forwarded", subId: r.id, reference: r.reference }, `Marked as paid. ${r.from} is told by SMS.`); });
      default: return main("Done", () => void tick(r, true));
    }
  }

  return (
    <>
      <PageInfo>Everything that waits on you, from every page: shop orders, people who want a hotspot set up, owners asking for their referral money, ISP bills to pay on, and installers to approve. Use the button on the row when you have dealt with it. The number beside Requests in the menu is how many are waiting.</PageInfo>
      <DateBar value={period} onChange={setPeriod} nowMs={nowMs} testId="requests-period">
        <div className="inline-flex rounded-lg border border-line bg-surface p-1" role="tablist">
          {([["waiting", "Waiting"], ["done", "Done"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={show === id} onClick={() => { setShow(id); setKind(""); }} data-testid={`requests-tab-${id}`} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${show === id ? "bg-primary text-on-primary" : "text-muted"}`}>
              {label} ({dated.filter((r) => r.waiting === (id === "waiting")).length})
            </button>
          ))}
        </div>
      </DateBar>
      {msg && <p className={`mb-4 rounded-lg px-4 py-2 text-sm font-semibold ${msg.ok ? "bg-soft text-ink" : "bg-red-50 text-red-700"}`} data-testid="requests-message">{msg.text}</p>}
      {elsewhere > 0 && show === "waiting" && (
        <p className="mb-4 text-sm text-ink-2">{elsewhere} more waiting outside these dates. <button type="button" className="font-bold underline" onClick={() => setPeriod(newPeriod("all"))}>Show them</button></p>
      )}
      {inTab.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" aria-pressed={!kind} onClick={() => setKind("")} className={chip(!kind)}>Everything</button>
          {KINDS.map((k) => { const n = inTab.filter((r) => r.kind === k.id).length; return n > 0 && <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(kind === k.id ? "" : k.id)} className={chip(kind === k.id)}>{k.label} ({n})</button>; })}
        </div>
      )}

      <Card>
        <Table head={["When", "From", "What", "Amount", "Contact", ""]} empty={rows.length ? undefined : show === "waiting" ? (period.id === "all" ? "Nothing is waiting on you." : `Nothing waiting from ${selLabel(period, nowMs).split(" · ")[0]!.toLowerCase()}.`) : "Nothing here in this period."}>
          {rows.map((r) => {
            const k = KINDS.find((x) => x.id === r.kind)!;
            return (
              <tr key={r.key} className="align-top" data-testid="request-row">
                <Td className="whitespace-nowrap">{r.at ? when(r.at) : "—"}</Td>
                <Td>{r.tenantId ? <Link href={`/super-admin/businesses/${r.tenantId}`} className="font-semibold text-ink hover:underline">{r.from}</Link> : <span className="font-semibold text-ink">{r.from}</span>}</Td>
                <Td className="max-w-[340px]">
                  <span className="font-semibold text-ink">{r.what}</span>
                  <p className="break-words text-xs">{r.detail}</p>
                </Td>
                <Td className="whitespace-nowrap font-semibold text-ink">{r.amount === null ? "—" : platformMoney(r.amount, 2, r.currency)}</Td>
                <Td><ContactLinks owner={r.contact as NonNullable<Owner>} compact /></Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-2">
                    {!r.waiting && <Badge tone={/Rejected|Cancelled/.test(r.state) ? "red" : r.state === "Expired" ? "grey" : "green"}>{r.state}</Badge>}
                    {actions(r)}
                    {k.page && <Link href={pageFor(r, k.page)} data-testid="request-open" className="text-xs font-semibold underline">{k.open}</Link>}
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
