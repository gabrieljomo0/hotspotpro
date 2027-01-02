"use client";

// Super admin → Requests: one list of everything waiting on the super admin, with the button that settles it.

import Link from "next/link";
import { useState } from "react";
import { CreditCard, HandCoins, HardHat, KeyRound, MessageSquareText, ShieldCheck, ReceiptText, ShoppingBag, Star, Wifi, type LucideIcon } from "lucide-react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { newPeriod, selBounds, selLabel, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

import { DateBar } from "../DateBar";
import { ListBar } from "../ListBar";
import { Badge, Card, ContactLinks, Loading, PageInfo, api, dangerButton, primaryButton, quietButton, useApi, when, type Owner } from "../ui";

export type RequestItem = {
  key: string; kind: "withdrawal" | "order" | "estimate" | "installer" | "isp" | "gateway" | "password" | "code" | "review" | "sender"; id: string; reference?: string;
  at: string; from: string; tenantId?: string; contact: { name: string; phone: string; whatsapp: string; email: string };
  what: string; detail: string; amount: number | null; currency?: string; waiting: boolean; state: string;
};
export type Requests = { items?: RequestItem[] };

const KINDS: { id: RequestItem["kind"]; label: string; page: string; open: string; icon: LucideIcon }[] = [
  { id: "order", label: "Shop orders", page: "/super-admin/shop", open: "Open order", icon: ShoppingBag },
  { id: "estimate", label: "Hotspot setups", page: "/super-admin/hotspot-plans", open: "Open invoice", icon: Wifi },
  { id: "withdrawal", label: "Withdrawals", page: "/super-admin/referrals", open: "Open referrals", icon: HandCoins },
  { id: "isp", label: "ISP bills", page: "/super-admin/isp", open: "Open ISP bills", icon: ReceiptText },
  { id: "installer", label: "Installers", page: "/super-admin/installers", open: "Open application", icon: HardHat },
  { id: "review", label: "Device reviews", page: "/super-admin/reviews", open: "Open review", icon: Star },
  { id: "sender", label: "SMS names", page: "", open: "", icon: MessageSquareText },
  { id: "password", label: "Password links", page: "", open: "", icon: KeyRound },
  { id: "code", label: "Payment codes", page: "", open: "", icon: ShieldCheck },
  { id: "gateway", label: "Payment gateways", page: "", open: "", icon: CreditCard },
];
/** The page for one request. An order or an invoice opens that person's own one. */
function pageFor(r: RequestItem, page: string) {
  if (r.kind === "estimate") return `${page}?invoice=${encodeURIComponent(r.id)}`;
  if (r.kind === "order") return `${page}?order=${encodeURIComponent(r.what.split(" · ").pop()!)}`;
  return page;
}
/** The row buttons are a little smaller than a page's own. */
const small = "whitespace-nowrap !px-3 !py-2";

export default function RequestsPage() {
  const { data, error, reload } = useApi<Requests>("/api/super/requests", 30000);
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const [show, setShow] = useState<"waiting" | "done">("waiting");
  const [kind, setKind] = useState<RequestItem["kind"] | "">("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState("");
  usePlatformCurrency(); // re-render once the platform currency is known
  if (!data) return <Loading error={error} />;

  const all = data.items ?? [];
  const range = selBounds(period, nowMs, 0);
  // "All time" also counts what came in since the page was opened.
  const dated = all.filter((r) => period.id === "all" || within(Date.parse(r.at), range.start, range.end, false));
  const inTab = dated.filter((r) => r.waiting === (show === "waiting"));
  const q = query.trim().toLowerCase();
  const found = inTab.filter((r) => !q || `${r.from} ${r.what} ${r.detail} ${r.contact.name} ${r.contact.phone} ${r.contact.email}`.toLowerCase().includes(q));
  const rows = found.filter((r) => !kind || r.kind === kind);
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

  /** A new "choose your password" link, opened in WhatsApp to the number on their account; without a number it is shown to copy. */
  async function sendPasswordLink(r: RequestItem) {
    const number = r.contact.whatsapp || r.contact.phone;
    const code = r.kind === "code";
    if (code ? !(await askConfirm(`Send ${r.from} their payment code? ${number ? `WhatsApp opens with the message ready for ${number}.` : "They have no phone number saved, so you get the message to copy."} Whoever has it can set where the money goes: be sure it is the owner's own number.`, "Get the code")) : !(await askConfirm(`Make a link for ${r.from} to choose a new password? It works once, for 3 days. ${number ? `WhatsApp opens with the message ready for ${number}, the number on their account.` : "They have no phone number saved, so you get the link to copy. Send it to their own email only."}`, "Make the link"))) return;
    // Opened now, while the click still counts: a phone blocks windows opened later.
    const chat = number ? window.open("", "_blank") : null;
    setBusy(r.key);
    setMsg(null);
    setLink("");
    try {
      const made = await api<{ link: string; whatsappUrl: string | null }>(`/api/super/tenants/${r.tenantId}/account`, { method: "POST", body: JSON.stringify(code ? { action: "money-code" } : { action: "send-link", allow: "password", whatsapp: number || undefined }) });
      if (made.whatsappUrl && chat) chat.location.href = made.whatsappUrl;
      else chat?.close();
      setLink(made.link);
      setMsg({ ok: true, text: `The ${code ? "code" : "link"} for ${r.from} is ready.${made.whatsappUrl && chat ? " Press send in WhatsApp." : " Copy it and send it to them."}` });
      await reload();
    } catch (e) {
      chat?.close();
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  /** Only after the name exists at the SMS company: before that its texts are refused (buyers then get the usual one). */
  async function approveSender(r: RequestItem) {
    if (await askConfirm(`Has your SMS company accepted the sender name ${r.id}? Create it there first. After this, people who buy online at ${r.from} get their text from ${r.id}.`, "Yes, approve it"))
      void run(r, "/api/super/sender-names", "POST", { tenantId: r.tenantId, name: r.id, action: "approve" }, `Approved. Buyers at ${r.from} now get texts from ${r.id}.`);
  }

  function actions(r: RequestItem) {
    const main = (label: string, onClick: () => void) => <button type="button" disabled={!!busy} onClick={onClick} className={`${primaryButton} ${small}`} data-testid="request-main">{label}</button>;
    const no = (label: string, onClick: () => void) => <button type="button" disabled={!!busy} onClick={onClick} className={`${dangerButton} ${small}`}>{label}</button>;
    const sender = (action: string, done: string) => run(r, "/api/super/sender-names", "POST", { tenantId: r.tenantId, name: r.id, action }, done);
    if (!r.waiting && r.kind === "sender") return r.state === "Approved"
      ? no("Stop", async () => { if (await askConfirm(`Stop texts from ${r.id}? Buyers at ${r.from} get the usual text from your own name again.`, "Stop")) void sender("stop", "Stopped."); })
      : <button type="button" disabled={!!busy} onClick={() => void approveSender(r)} className={`${quietButton} ${small}`}>Approve after all</button>;
    if (!r.waiting) return (r.kind === "gateway" || r.kind === "estimate") && r.state === "Done" ? <button type="button" disabled={!!busy} onClick={() => void tick(r, false)} className={`${quietButton} ${small}`}>Reopen</button> : null;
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
      case "review": return <>
        {main("Approve", () => void run(r, "/api/super/reviews", "POST", { action: "approve", id: r.id }, "The review is on the website now."))}
        {no("Reject", () => void run(r, "/api/super/reviews", "POST", { action: "reject", id: r.id }, "Rejected. It is not shown."))}
      </>;
      case "isp": return main("I paid the bill", async () => { if (await askConfirm(`Have you paid ${cash} to the provider for ${r.from}? They get an SMS that it is paid.`, "Yes, I paid it")) void run(r, "/api/super/isp", "POST", { action: "forwarded", subId: r.id, reference: r.reference }, `Marked as paid. ${r.from} is told by SMS.`); });
      case "sender": return <>
        <button type="button" onClick={() => void navigator.clipboard.writeText(r.id).then(() => setMsg({ ok: true, text: `Copied ${r.id}. Create it at your SMS company, then approve it here.` }))} className={`${quietButton} ${small}`}>Copy name</button>
        {main("Approve", () => void approveSender(r))}
        {no("Reject", async () => { if (await askConfirm(`Reject the sender name ${r.id}? ${r.from} is told to choose another one.`, "Reject")) void sender("reject", "Rejected."); })}
      </>;
      case "password": return main("Send link", () => void sendPasswordLink(r));
      case "code": return main("Send code", () => void sendPasswordLink(r));
      default: return main("Done", () => void tick(r, true));
    }
  }

  return (
    <>
      <PageInfo>Everything that waits on you, from every page: shop orders, people who want a hotspot set up, owners asking for their referral money, owners who forgot their password, ISP bills to pay on, SMS names to create, and installers to approve. Use the button on the row when you have dealt with it. The number beside Requests in the menu is how many are waiting.</PageInfo>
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
      {link && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <input readOnly value={link} aria-label="Message to send" onFocus={(e) => e.target.select()} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3" data-testid="password-link" />
          <button type="button" className={`${quietButton} ${small}`} onClick={() => void navigator.clipboard.writeText(link).then(() => setMsg({ ok: true, text: "Copied." }))}>Copy</button>
        </p>
      )}
      {elsewhere > 0 && show === "waiting" && (
        <p className="mb-4 text-sm text-ink-2">{elsewhere} more waiting outside these dates. <button type="button" className="font-bold underline" onClick={() => setPeriod(newPeriod("all"))}>Show them</button></p>
      )}
      <ListBar
        query={query}
        onQuery={setQuery}
        placeholder="Search a name, phone, order or place"
        pills={[{ id: "" as const, label: "Everything", count: found.length }, ...KINDS.map((k) => ({ id: k.id, label: k.label, count: found.filter((r) => r.kind === k.id).length })).filter((p) => p.count > 0 || p.id === kind)]}
        value={kind}
        onPick={setKind}
        testId="requests-kind"
      />

      <Card flush>
        {rows.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">{q ? "Nothing matches your search." : show === "waiting" ? (period.id === "all" ? "Nothing is waiting on you." : `Nothing waiting from ${selLabel(period, nowMs).split(" · ")[0]!.toLowerCase()}.`) : "Nothing here in this period."}</p>}
        <ul className="divide-y divide-line-soft">
          {rows.map((r) => {
            const k = KINDS.find((x) => x.id === r.kind)!;
            return (
              <li key={r.key} className="grid gap-x-5 gap-y-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:px-5 xl:grid-cols-[minmax(0,1fr)_120px_190px_310px] xl:items-center" data-testid="request-row">
                <div className="flex min-w-0 gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft text-ink" title={k.label}><k.icon size={18} /></span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      {r.tenantId ? <Link href={`/super-admin/businesses/${r.tenantId}`} className="font-bold text-ink hover:underline">{r.from}</Link> : <span className="font-bold text-ink">{r.from}</span>}
                      <span className="text-xs text-muted">{r.at ? when(r.at) : "—"}</span>
                    </p>
                    <p className="text-sm font-semibold text-ink-2">{r.what}</p>
                    <p className="break-words text-xs text-muted">{r.detail}</p>
                  </div>
                </div>
                <p className="whitespace-nowrap text-base font-bold tabular-nums text-ink max-md:pl-[52px] md:text-right">{r.amount === null ? "" : platformMoney(r.amount, 2, r.currency)}</p>
                <div className="max-md:pl-[52px]"><ContactLinks owner={r.contact as NonNullable<Owner>} compact /></div>
                <div className="flex flex-wrap items-center gap-2 max-md:pl-[52px] md:justify-end">
                  {!r.waiting && <Badge tone={/Rejected|Cancelled/.test(r.state) ? "red" : r.state === "Expired" ? "grey" : "green"}>{r.state}</Badge>}
                  {k.page && <Link href={pageFor(r, k.page)} data-testid="request-open" className={`${quietButton} ${small}`}>{k.open}</Link>}
                  {actions(r)}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
