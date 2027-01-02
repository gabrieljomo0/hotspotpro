// Super admin → Requests: everything that waits on the super admin, from every page, in one list.

import { listInstallerApps } from "./certifiedInstallers";
import { listReviews } from "./deviceReviews";
import { listEstimates } from "./hotspotPlan";
import { superIsp } from "./ispSubscriptions";
import { listOrders } from "./shop";
import { waitingMoneyCode } from "./moneyCode";
import { listAccounts, listTenants, platformSettings } from "./store";
import { gatewayRequests, ownerOf } from "./superStats";

export type RequestItem = {
  /** Unique, and what a tick-off is remembered by (estimates and gateways). */
  key: string;
  kind: "withdrawal" | "order" | "estimate" | "installer" | "isp" | "gateway" | "password" | "code" | "review" | "sender";
  /** The record itself, for the action buttons. */
  id: string; reference?: string;
  at: string;
  from: string; tenantId?: string;
  contact: { name: string; phone: string; whatsapp: string; email: string };
  what: string; detail: string;
  amount: number | null; currency?: string;
  waiting: boolean;
  /** In words: Waiting, Paid, Confirmed… */
  state: string;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const iso = (s: string) => { const t = Date.parse(s); return Number.isFinite(t) ? new Date(t).toISOString() : ""; };
const person = (name: string, phone = "", email = "", whatsapp = phone) => ({ name, phone, whatsapp, email });

export function requestItems(now = Date.now()): RequestItem[] {
  const handled = platformSettings().handledRequests ?? [];
  const out: RequestItem[] = [];
  for (const t of listTenants()) {
    const o = t.referralWithdrawals?.length ? ownerOf(t) : null;
    for (const w of t.referralWithdrawals ?? []) out.push({
      key: `withdrawal:${t.id}:${w.id}`, kind: "withdrawal", id: w.id, at: w.at, from: t.name, tenantId: t.id,
      contact: person(o?.name ?? "", o?.phone, o?.email, o?.whatsapp || o?.phone),
      what: "Wants their referral money", detail: [w.method, w.account, w.accountName, w.note].filter(Boolean).join(" · "), amount: w.amount,
      waiting: w.status === "pending", state: w.status === "pending" ? "Waiting" : cap(w.status),
    });
  }
  for (const o of listOrders()) out.push({
    key: `order:${o.id}`, kind: "order", id: o.id, at: o.createdAt, from: o.name, contact: person(o.name, o.phone, o.email),
    what: `Ordered from the shop · ${o.number}`,
    detail: [o.items.map((i) => `${i.qty} × ${i.name}`).join(", "), `${o.address}, ${o.region}`, o.payment?.method === "online" ? (o.payment.status === "paid" ? "Paid online" : "Online payment not finished") : o.payment?.method === "transfer" ? (o.payment.status === "paid" ? "Paid" : o.payment.saidAt ? `Says it is sent, ID ${o.payment.reference}: check it on the Shop page` : "Has not sent the money yet") : "Pays on delivery"].join(" · "),
    amount: o.total, currency: o.currency, waiting: o.status === "new", state: o.status === "new" ? "Waiting" : cap(o.status),
  });
  for (const e of listEstimates()) {
    const key = `estimate:${e.id}`, done = handled.includes(key), over = Date.parse(e.validUntil) < now;
    out.push({
      key, kind: "estimate", id: e.id, at: e.createdAt, from: e.name, contact: person(e.name, e.phone, e.email),
      what: `Wants a hotspot set up · ${e.number}`, detail: [e.typeName, e.users > 0 ? `${e.users} users` : "", [e.location, e.region].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
      amount: e.total || null, waiting: !done && !over, state: done ? "Done" : over ? "Expired" : "Waiting",
    });
  }
  for (const a of listInstallerApps()) out.push({
    key: `installer:${a.id}`, kind: "installer", id: a.id, at: a.createdAt, from: a.name, contact: person(a.name, a.phone, a.email),
    what: "Wants to be a certified installer", detail: [a.business, [a.town, a.region].filter(Boolean).join(", "), a.brands.join(", ")].filter(Boolean).join(" · "), amount: null,
    waiting: a.status === "pending", state: a.status === "pending" ? "Waiting" : cap(a.status),
  });
  for (const r of listReviews()) {
    const a = listAccounts().find((x) => x.id === r.accountId);
    out.push({
      key: `review:${r.id}`, kind: "review", id: r.id, at: r.createdAt, from: r.name, contact: person(r.name, a?.phone, a?.email, a?.whatsapp || a?.phone),
      what: `Rated ${r.device} · ${r.stars} of 5`, detail: r.text, amount: null, waiting: r.status === "pending", state: r.status === "pending" ? "Waiting" : cap(r.status),
    });
  }
  for (const s of superIsp().subs) for (const p of s.allPayments) out.push({
    key: `isp:${p.reference}`, kind: "isp", id: s.id, reference: p.reference, at: p.at, from: s.name, tenantId: s.tenantId ?? undefined, contact: person(s.name, s.phone, s.email),
    what: `Paid you for ${s.provider}`, detail: `Pay the provider for account ${s.accountNumber}`, amount: p.bill,
    waiting: !p.forwardedAt, state: p.forwardedAt ? "Paid" : "Waiting",
  });
  // Business owners who forgot their password while no link could be sent to them. Sending them one takes it off the list.
  for (const a of listAccounts()) if (a.role === "admin" && a.resetAskedAt && a.resetAskedAt > (a.lastLoginAt ?? "")) {
    const t = listTenants().find((x) => x.id === a.tenantId);
    out.push({
      key: `password:${a.id}`, kind: "password", id: a.id, at: a.resetAskedAt, from: t?.name || a.name || a.email, tenantId: a.tenantId,
      contact: person(a.name ?? "", a.phone, a.email, a.whatsapp || a.phone),
      what: "Forgot their password", detail: "Send them a link to choose a new one", amount: null, waiting: true, state: "Waiting",
    });
  }
  // A client who wants to set where the money goes, and whose code could not go by SMS.
  for (const a of listAccounts()) {
    const code = waitingMoneyCode(a, now);
    if (code && !code.sent) out.push({
      key: `code:${a.id}`, kind: "code", id: a.id, at: code.askedAt, from: listTenants().find((x) => x.id === a.tenantId)?.name || a.name || a.email, tenantId: a.tenantId,
      contact: person(a.name ?? "", a.phone, a.email, a.phone),
      what: "Wants to set up payments", detail: "Make sure the number is the owner's, not the installer's, then send them the code", amount: null, waiting: true, state: "Waiting",
    });
  }
  // SMS sender names businesses ask for: created at the SMS company first, then approved here.
  for (const t of listTenants()) {
    const b = t.buyerSms;
    if (!b?.name || !b.askedAt) continue;
    const o = ownerOf(t);
    out.push({
      key: `sender:${t.id}`, kind: "sender", id: b.name, at: b.askedAt, from: t.name, tenantId: t.id, contact: person(o?.name ?? "", o?.phone, o?.email, o?.whatsapp || o?.phone),
      what: `Wants the SMS sender name ${b.name}`, detail: `Message: ${b.message}`, amount: null, waiting: b.status === "pending", state: b.status === "pending" ? "Waiting" : cap(b.status ?? ""),
    });
  }
  for (const g of gatewayRequests(handled)) out.push({
    key: g.key, kind: "gateway", id: g.key, at: iso(g.requestedAt), from: g.business, tenantId: g.tenantId,
    contact: person(g.owner?.name ?? "", g.owner?.phone, g.owner?.email, g.owner?.whatsapp || g.owner?.phone),
    what: `Wants the ${g.gatewayName} payment gateway`, detail: [g.reason, g.loginUrl, g.testUsername && `Test user: ${g.testUsername}`].filter(Boolean).join(" · "), amount: null,
    waiting: !g.handled, state: g.handled ? "Done" : "Waiting",
  });
  return out.sort((a, b) => Number(b.waiting) - Number(a.waiting) || b.at.localeCompare(a.at));
}
