"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ExternalLink, LifeBuoy, Send } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import {
  Badge, Card, ContactLinks, Loading, SubscriptionBadge, Table, Td, ago, inputClass, money, primaryButton, quietButton, useApi,
  type HelpReason, type Owner, type Subscription, PageInfo } from "../ui";
import { dayText } from "@/lib/dates";
import { ContactTools, plural, type Person } from "../ContactTools";
import { ListBar } from "../ListBar";
import { openDashboard } from "../openDashboard";
import { dayMs, sumDays } from "../period";
import { MessageOwners, type Reach } from "./MessageOwners";

type Contact = { id: string; name: string; phone: string; email: string; joinedAt: string | null };

export type TenantRow = {
  id: string; tag: string; name: string; status: "active" | "suspended"; createdAt: string;
  owner: Owner;
  stats: {
    routers: number; routersOnline: number; vouchers: number; agents: number; installers: number; activeUsers: number;
    paymentsPaid: number; paymentsPending: number; revenue30d: Record<string, number>; lastActivityAt: string | null;
  };
  subscription: Subscription;
  testing?: { at: string } | null;
  billing: { autoRenew: boolean; method: string | null; lastRenewalFailed: boolean; lastResult: string | null };
  referredBy: { id: string; name: string } | null;
  /** Vouchers used and paid for, per day: how many, how many online, and their worth. */
  voucherSales?: Record<string, { n: number; on: number; m: Record<string, number> }>;
  help: HelpReason[];
};

/** Vouchers sold in the chosen dates: how many, how many of them online, and their worth. */
function salesIn(days: TenantRow["voucherSales"], start: number, end: number) {
  const on = Object.entries(days ?? {}).reduce((n, [d, row]) => (dayMs(d) >= start && dayMs(d) < end ? n + row.on : n), 0);
  return { ...sumDays(days, start, end), on };
}

type Status = "any" | "trial" | "paid" | "grace" | "locked" | "free" | "suspended";
type Routers = "any" | "none" | "offline" | "online";
type Kind = "any" | "help" | "testing";
type Filters = { status: Status; routers: Routers; kind: Kind };

const STATUS: [Status, string][] = [["any", "Any subscription"], ["trial", "On trial"], ["paid", "Paid"], ["grace", "In grace"], ["locked", "Deactivated"], ["free", "Free access"], ["suspended", "Suspended"]];
const ROUTERS: [Routers, string][] = [["any", "With or without"], ["none", "No router yet"], ["offline", "All offline"], ["online", "At least one online"]];
const KINDS: [Kind, string][] = [["any", "Every business"], ["help", "Needs help"], ["testing", "Testing accounts"]];
const NO_FILTERS: Filters = { status: "any", routers: "any", kind: "any" };

function hasStatus(t: TenantRow, f: Status) {
  if (f === "any") return true;
  if (f === "suspended") return t.status === "suspended";
  if (t.status === "suspended") return false;
  if (f === "free") return t.subscription.given === true;
  if (f === "locked" && (t.subscription.routers ?? []).some((r) => r.locked)) return true;
  return t.subscription.mode === f;
}
const hasRouters = (t: TenantRow, f: Routers) =>
  f === "any" || (f === "none" ? t.stats.routers === 0 : f === "online" ? t.stats.routersOnline > 0 : t.stats.routers > 0 && t.stats.routersOnline === 0);
const isKind = (t: TenantRow, f: Kind) => f === "any" || (f === "help" ? t.help.length > 0 : !!t.testing);
const matches = (t: TenantRow, f: Filters) => hasStatus(t, f.status) && hasRouters(t, f.routers) && isKind(t, f.kind);

/** Links from other pages open the list already cut down: ?filter=trial, help, norouter… */
function filtersFrom(asked: string | null): Filters {
  if (asked === "norouter") return { ...NO_FILTERS, routers: "none" };
  return { ...NO_FILTERS, status: STATUS.find(([id]) => id === asked)?.[0] ?? "any", kind: KINDS.find(([id]) => id === asked)?.[0] ?? "any" };
}

/** One choice of the filter form; each option says how many businesses it leaves with the other choices kept. */
function Choice<T extends string>({ label, options, value, onChange, count, testId }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void; count: (v: T) => number; testId: string }) {
  return (
    <label className="block min-w-40 flex-1 text-xs font-semibold text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} data-testid={testId} className={`${inputClass} mt-1 font-semibold ${value === "any" ? "" : "border-focus!"}`}>
        {options.map(([id, text]) => <option key={id} value={id}>{text} ({count(id)})</option>)}
      </select>
    </label>
  );
}

function BusinessesList() {
  const { data, error } = useApi<{ tenants: TenantRow[] }>("/api/super/tenants");
  const asked = useSearchParams().get("filter");
  const { data: book } = useApi<{ contacts: Contact[] } & Reach>("/api/super/contact-book", 60000);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(() => filtersFrom(asked));
  const [ticked, setTicked] = useState<string[]>([]);
  const [writing, setWriting] = useState<Person[] | null>(null);
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("month"));
  const [nowMs] = useState(() => Date.now());

  // Straight into a business's own dashboard, to see what they see and help them.
  async function open(tenantId: string) {
    setOpening(tenantId);
    try {
      await openDashboard(tenantId);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Could not open the dashboard.");
    }
    setOpening(null);
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tenants ?? [])
      .filter((t) => matches(t, filters))
      .filter((t) => !q || `${t.name} ${t.tag} ${t.owner?.name ?? ""} ${t.owner?.email ?? ""} ${t.owner?.phone ?? ""} ${t.owner?.whatsapp ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (filters.kind === "help" ? Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)) : 0) || b.createdAt.localeCompare(a.createdAt));
  }, [data, query, filters]);

  if (!data) return <Loading error={error} />;
  const { start, end } = selBounds(period, nowMs, 0);
  const total = rows.reduce((acc, t) => {
    const x = salesIn(t.voucherSales, start, end);
    acc.n += x.n;
    for (const [cur, v] of Object.entries(x.m)) acc.m[cur] = Math.round(((acc.m[cur] ?? 0) + v) * 100) / 100;
    return acc;
  }, { n: 0, m: {} as Record<string, number> });
  const count = (patch: Partial<Filters>) => data.tenants.filter((t) => matches(t, { ...filters, ...patch })).length;
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const filtered = Object.values(filters).some((v) => v !== "any");
  // Ticked ones, or everyone in the list. Only what is on screen counts, so nobody hidden is ever messaged.
  const chosen = rows.filter((t) => ticked.includes(t.id));
  const owners = new Map((book?.contacts ?? []).map((c) => [c.id, c]));
  const people: Person[] = (chosen.length ? chosen : rows).flatMap((t) => {
    const c = t.owner && owners.get(t.owner.id);
    return c ? [{ name: c.name, phone: c.phone, email: c.email, type: "Business owner", business: t.name, joinedAt: c.joinedAt }] : [];
  });

  return (
    <>
      <PageInfo>Everyone who has created an account. Search by name, email or phone; open one to see its details and help them. Copy, Download and Send message use the owners of the businesses in the list, or only the ones you tick.</PageInfo>

      <ListBar
        query={query} onQuery={setQuery} placeholder="Search by client ID, business, owner, email or phone"
        form={(
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="business-filters">
            <Choice label="Subscription" testId="filter-status" options={STATUS} value={filters.status} onChange={(status) => set({ status })} count={(status) => count({ status })} />
            <Choice label="Routers" testId="filter-routers" options={ROUTERS} value={filters.routers} onChange={(routers) => set({ routers })} count={(routers) => count({ routers })} />
            <Choice label="Show" testId="filter-kind" options={KINDS} value={filters.kind} onChange={(kind) => set({ kind })} count={(kind) => count({ kind })} />
            <button type="button" disabled={!filtered} onClick={() => setFilters(NO_FILTERS)} data-testid="filter-clear" className={quietButton}>Clear filters</button>
          </div>
        )}
      >
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} testId="sales-period" />
      </ListBar>

      <Card
        title={chosen.length ? `${chosen.length} chosen` : plural(rows.length, "business").replace("businesss", "businesses")}
        subtitle={`Sales, ${selLabel(period, nowMs).split(" · ").pop()}: ${money(total.m)} · ${plural(total.n, "voucher")} sold`}
        action={(
          <ContactTools title="Business owners" people={people}>
            <button type="button" disabled={!people.length || !book} onClick={() => setWriting(people)} data-testid="message-button" className={`inline-flex items-center gap-1.5 ${primaryButton} py-1.5!`}><Send size={14} /> Send message</button>
          </ContactTools>
        )}
      >
        <Table head={["", "Business", "Owner", "Subscription", "Routers", "Sales", "Last seen", ""]} empty={rows.length ? undefined : "No businesses match."}>
          {rows.map((t) => (
            <tr
              key={t.id}
              data-testid="business-row"
              onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button,input,label")) router.push(`/super-admin/businesses/${t.id}`); }}
              className="cursor-pointer align-top hover:bg-soft-2"
            >
              <Td className="md:w-10 md:pr-0!">
                <label className="inline-flex items-center gap-2 py-0.5 text-xs text-muted">
                  <input type="checkbox" aria-label={`Choose ${t.name}`} checked={ticked.includes(t.id)} onChange={(e) => setTicked((c) => (e.target.checked ? [...c, t.id] : c.filter((id) => id !== t.id)))} className="h-4 w-4" />
                  <span className="md:hidden">Choose</span>
                </label>
              </Td>
              <Td className="md:min-w-[160px]">
                <Link href={`/super-admin/businesses/${t.id}`} className="font-semibold text-ink hover:underline">{t.name}</Link>
                {t.testing && <span className="ml-2"><Badge tone="amber">Testing account</Badge></span>}
                {t.referredBy && (
                  <p className="mt-0.5 text-xs text-muted" data-testid="referred-by">
                    Referred by <Link href={`/super-admin/businesses/${t.referredBy.id}`} className="font-semibold text-ink-2 hover:underline">{t.referredBy.name}</Link>
                  </p>
                )}
                {t.help.length > 0 && (
                  <p className={`mt-1 flex items-center gap-1 text-xs font-semibold ${t.help.some((h) => h.urgent) ? "text-red-600" : "text-amber-700"}`}>
                    <LifeBuoy size={12} /> {t.help[0].text}{t.help.length > 1 ? ` +${t.help.length - 1}` : ""}
                  </p>
                )}
              </Td>
              <Td>
                {t.owner ? <>{t.owner.name || "—"}<p className="text-xs text-faint [overflow-wrap:anywhere]">{t.owner.email || t.owner.phone}</p><div className="mt-1.5"><ContactLinks owner={t.owner} compact /></div></> : "—"}
              </Td>
              <Td>
                <SubscriptionBadge sub={t.subscription} suspended={t.status === "suspended"} />
                {t.billing.autoRenew && <p className="mt-1 text-xs text-emerald-700">Auto-renew on</p>}
              </Td>
              <Td>
                {t.stats.routers === 0 ? <span className="text-faint">none</span> : <Badge tone={t.stats.routersOnline === 0 ? "red" : "green"}>{t.stats.routersOnline}/{t.stats.routers} online</Badge>}
              </Td>
              <Td className="whitespace-nowrap">
                <span data-testid="business-sales">{(() => {
                  const x = salesIn(t.voucherSales, start, end);
                  return x.n === 0 ? <span className="text-faint">no sales</span> : (
                    <>
                      <span className="font-semibold text-ink">{money(x.m)}</span>
                      <span className="block text-xs text-faint">{x.n} sold{x.on ? ` · ${x.on} online` : ""}</span>
                    </>
                  );
                })()}</span>
              </Td>
              <Td className="whitespace-nowrap">{ago(t.owner?.lastLoginAt)}<p className="text-xs text-faint">Joined {dayText(t.createdAt)}</p></Td>
              <Td>
                <button
                  type="button"
                  data-testid="open-dashboard"
                  disabled={opening !== null}
                  onClick={() => void open(t.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
                >
                  <ExternalLink size={13} /> {opening === t.id ? "Opening…" : "Open dashboard"}
                </button>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      {writing && book && <MessageOwners people={writing} reach={book} onClose={() => setWriting(null)} />}
    </>
  );
}

/** Starts afresh when the filter in the address changes (a menu search result opened from this same page). */
function BusinessesByAddress() {
  return <BusinessesList key={useSearchParams().get("filter") ?? "all"} />;
}

export default function BusinessesPage() {
  return (
    <Suspense fallback={<Loading error={null} />}>
      <BusinessesByAddress />
    </Suspense>
  );
}
