"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useMemo, useState } from "react";
import { ChevronDown, Eraser, ExternalLink, FileText, LifeBuoy, Megaphone, Send } from "lucide-react";

import { PeriodPicker, newPeriod, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import {
  Badge, Card, Loading, SubscriptionBadge, Table, Td, ago, inputClass, money, primaryButton, quietButton, useApi,
  type HelpReason, type Owner, type Subscription, PageInfo } from "../ui";
import { dayText } from "@/lib/dates";
import { ContactTools, plural, type Person } from "../ContactTools";
import { ListBar } from "../ListBar";
import { openDashboard } from "../openDashboard";
import { ContactItems, RowMenu } from "../RowMenu";
import { MenuGroup, MenuItem } from "@/components/dashboard/shared/ActionMenu";
import { AgentsUnder } from "./AgentsUnder";
import { ClearDialog, ClearItems, type ClearAsk, type ClearWhat } from "./ClearDialog";
import { PeopleList } from "./PeopleList";
import type { PeopleData, PersonRow } from "./PersonMenu";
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
  /** Example agents early versions came with, still there. */
  examples: number;
  /** A super admin's own business: never cleared or deleted. */
  own: boolean;
};

const MONTH_MS = 30 * 86400000;
/** The last time anyone signed in, changed something, paid or went online here (at first: the day it was created). */
const lastUsed = (t: TenantRow) => [t.createdAt, t.owner?.lastLoginAt ?? "", t.stats.lastActivityAt ?? ""].sort().at(-1)!;

/** Vouchers sold in the chosen dates: how many, how many of them online, and their worth. */
function salesIn(days: TenantRow["voucherSales"], start: number, end: number) {
  const on = Object.entries(days ?? {}).reduce((n, [d, row]) => (dayMs(d) >= start && dayMs(d) < end ? n + row.on : n), 0);
  return { ...sumDays(days, start, end), on };
}

type Status = "any" | "trial" | "paid" | "grace" | "locked" | "free" | "suspended";
type Routers = "any" | "none" | "offline" | "online";
type Kind = "any" | "help" | "testing" | "agents" | "quiet" | "examples";
/** What the dates at the top choose: whose sales, or which businesses are in the list. */
type Dates = "any" | "joined" | "used";
type Filters = { status: Status; routers: Routers; kind: Kind; dates: Dates };

const STATUS: [Status, string][] = [["any", "Any subscription"], ["trial", "On trial"], ["paid", "Paid"], ["grace", "In grace"], ["locked", "Deactivated"], ["free", "Free access"], ["suspended", "Suspended"]];
const ROUTERS: [Routers, string][] = [["any", "With or without"], ["none", "No router yet"], ["offline", "All offline"], ["online", "At least one online"]];
const KINDS: [Kind, string][] = [["any", "Every business"], ["help", "Needs help"], ["agents", "Has agents"], ["quiet", "Not used for a month"], ["testing", "Testing accounts"], ["examples", "Has old examples"]];
const DATES: [Dates, string][] = [["any", "Sales only"], ["joined", "Joined then"], ["used", "Last used then"]];
const NO_FILTERS: Filters = { status: "any", routers: "any", kind: "any", dates: "any" };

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
const isKind = (t: TenantRow, f: Kind, now: number) =>
  f === "any" || (f === "help" ? t.help.length > 0 : f === "agents" ? t.stats.agents > 0 : f === "quiet" ? now - Date.parse(lastUsed(t)) > MONTH_MS : f === "examples" ? t.examples > 0 : !!t.testing);
type Range = { start: number; end: number };
const inDates = (t: TenantRow, f: Dates, { start, end }: Range) => {
  if (f === "any") return true;
  const at = Date.parse(f === "joined" ? t.createdAt : lastUsed(t));
  return at >= start && at < end;
};
const matches = (t: TenantRow, f: Filters, now: number, range: Range) => hasStatus(t, f.status) && hasRouters(t, f.routers) && isKind(t, f.kind, now) && inDates(t, f.dates, range);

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
  const { data, error, reload } = useApi<{ tenants: TenantRow[] }>("/api/super/tenants");
  const folk = useApi<PeopleData>("/api/super/people", 60000);
  const [agentsOf, setAgentsOf] = useState("");
  const [clearing, setClearing] = useState<ClearAsk | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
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
      setNote({ ok: false, text: e instanceof Error ? e.message : "Could not open the dashboard." });
    }
    setOpening(null);
  }

  const range = useMemo(() => selBounds(period, nowMs, 0), [period, nowMs]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tenants ?? [])
      .filter((t) => matches(t, filters, nowMs, range))
      .filter((t) => !q || `${t.name} ${t.tag} ${t.owner?.name ?? ""} ${t.owner?.email ?? ""} ${t.owner?.phone ?? ""} ${t.owner?.whatsapp ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (filters.kind === "help" ? Number(b.help.some((h) => h.urgent)) - Number(a.help.some((h) => h.urgent)) : 0) || b.createdAt.localeCompare(a.createdAt));
  }, [data, query, filters, nowMs, range]);
  const agents = useMemo(() => {
    const by = new Map<string, PersonRow[]>();
    for (const p of folk.data?.people ?? []) if (p.agentId) by.set(p.tenantId, [...(by.get(p.tenantId) ?? []), p]);
    return by;
  }, [folk.data]);

  if (!data) return <Loading error={error} />;
  const { start, end } = range;
  const total = rows.reduce((acc, t) => {
    const x = salesIn(t.voucherSales, start, end);
    acc.n += x.n;
    for (const [cur, v] of Object.entries(x.m)) acc.m[cur] = Math.round(((acc.m[cur] ?? 0) + v) * 100) / 100;
    return acc;
  }, { n: 0, m: {} as Record<string, number> });
  const count = (patch: Partial<Filters>) => data.tenants.filter((t) => matches(t, { ...filters, ...patch }, nowMs, range)).length;
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const filtered = Object.values(filters).some((v) => v !== "any");
  // Ticked ones, or everyone in the list. Only what is on screen counts, so nobody hidden is ever messaged.
  const chosen = rows.filter((t) => ticked.includes(t.id));
  const canClear = chosen.filter((t) => !t.own);
  const clear = (what: ClearWhat, list: TenantRow[]) => { setNote(null); setClearing({ what, rows: list.map(({ id, name }) => ({ id, name })) }); };
  const owners = new Map((book?.contacts ?? []).map((c) => [c.id, c]));
  const people: Person[] = (chosen.length ? chosen : rows).flatMap((t) => {
    const c = t.owner && owners.get(t.owner.id);
    return c ? [{ name: c.name, phone: c.phone, email: c.email, type: "Business owner", business: t.name, joinedAt: c.joinedAt }] : [];
  });

  return (
    <>
      <PageInfo>Everyone who has created an account. Search by name, email or phone; click one to see its details, or its agents to see who sells for it. The three dots hold everything else, such as clearing or deleting the account; tick several to do it to all of them at once. The dates choose whose sales you see; under Dates you can also list only businesses that joined, or were last used, then. Copy, Download and Send message use the owners in the list, or only the ones you tick.</PageInfo>

      <ListBar
        query={query} onQuery={setQuery} placeholder="Search by client ID, business, owner, email or phone"
        form={(
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="business-filters">
            <Choice label="Subscription" testId="filter-status" options={STATUS} value={filters.status} onChange={(status) => set({ status })} count={(status) => count({ status })} />
            <Choice label="Routers" testId="filter-routers" options={ROUTERS} value={filters.routers} onChange={(routers) => set({ routers })} count={(routers) => count({ routers })} />
            <Choice label="Show" testId="filter-kind" options={KINDS} value={filters.kind} onChange={(kind) => set({ kind })} count={(kind) => count({ kind })} />
            <Choice label="Dates" testId="filter-dates" options={DATES} value={filters.dates} onChange={(dates) => set({ dates })} count={(dates) => count({ dates })} />
            <button type="button" disabled={!filtered} onClick={() => setFilters(NO_FILTERS)} data-testid="filter-clear" className={quietButton}>Clear filters</button>
          </div>
        )}
      >
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} testId="sales-period" />
      </ListBar>

      {note && <p role="status" className={`mb-3 text-sm font-semibold ${note.ok ? "text-ink" : "text-red-600"}`}>{note.text}</p>}

      <Card
        title={chosen.length ? `${chosen.length} chosen` : plural(rows.length, "business").replace("businesss", "businesses")}
        subtitle={`Sales, ${selLabel(period, nowMs).split(" · ").pop()}: ${money(total.m)} · ${plural(total.n, "voucher")} sold`}
        action={(
          <ContactTools title="Business owners" people={people}>
            <button type="button" disabled={!people.length || !book} onClick={() => setWriting(people)} data-testid="message-button" className={`inline-flex items-center gap-1.5 ${primaryButton} py-1.5!`}><Send size={14} /> Send message</button>
            {rows.length > 1 && (
              <label className="inline-flex items-center gap-2 text-sm text-ink-2">
                <input type="checkbox" data-testid="tick-all" checked={chosen.length === rows.length} onChange={(e) => setTicked(e.target.checked ? rows.map((t) => t.id) : [])} className="h-4 w-4" /> Choose all
              </label>
            )}
            {canClear.length > 0 && <RowMenu label="Actions for the chosen businesses" testId="chosen-menu"><ClearItems onPick={(what) => clear(what, canClear)} /></RowMenu>}
          </ContactTools>
        )}
      >
        <Table head={["", "Business", "Owner", "Subscription", "Routers", "Agents", "Sales", "Last seen", ""]} empty={rows.length ? undefined : "No businesses match."}>
          {rows.map((t) => (
            <Fragment key={t.id}>
            <tr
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
                {t.owner ? <>{t.owner.name || "—"}<p className="text-xs text-faint [overflow-wrap:anywhere]">{t.owner.email || t.owner.phone}</p></> : "—"}
              </Td>
              <Td>
                <SubscriptionBadge sub={t.subscription} suspended={t.status === "suspended"} />
                {t.billing.autoRenew && <p className="mt-1 text-xs text-emerald-700">Auto-renew on</p>}
              </Td>
              <Td>
                {t.stats.routers === 0 ? <span className="text-faint">none</span> : <Badge tone={t.stats.routersOnline === 0 ? "red" : "green"}>{t.stats.routersOnline}/{t.stats.routers} online</Badge>}
              </Td>
              <Td>
                {agents.get(t.id)?.length ? (
                  <button type="button" aria-expanded={agentsOf === t.id} onClick={() => setAgentsOf(agentsOf === t.id ? "" : t.id)} data-testid="show-agents" className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-ink hover:underline">
                    {plural(agents.get(t.id)!.length, "agent")} <ChevronDown size={14} className={`transition ${agentsOf === t.id ? "rotate-180" : ""}`} />
                  </button>
                ) : <span className="text-faint">none</span>}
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
                <span className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  data-testid="open-dashboard"
                  disabled={opening !== null}
                  onClick={() => void open(t.id)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"
                >
                  <ExternalLink size={13} /> {opening === t.id ? "Opening…" : "Open"}
                </button>
                <RowMenu label={`Actions for ${t.name}`} testId="business-menu">
                  <MenuGroup>
                    <MenuItem icon={FileText} href={`/super-admin/businesses/${t.id}`}>Details and subscription</MenuItem>
                    <MenuItem icon={Megaphone} href={`/super-admin/announcements?business=${encodeURIComponent(t.id)}`}>Send a notice</MenuItem>
                  </MenuGroup>
                  {t.owner && <MenuGroup><ContactItems phone={t.owner.phone} whatsapp={t.owner.whatsapp} email={t.owner.email} /></MenuGroup>}
                  {!t.own && (
                    <MenuGroup>
                      {t.examples > 0 && <MenuItem icon={Eraser} testId="remove-examples" onClick={() => clear("examples", [t])}>Remove examples ({t.examples})</MenuItem>}
                      <ClearItems onPick={(what) => clear(what, [t])} />
                    </MenuGroup>
                  )}
                </RowMenu>
                </span>
              </Td>
            </tr>
            {agentsOf === t.id && !!agents.get(t.id)?.length && <tr><td colSpan={9} className="bg-soft-2 px-5 py-2"><AgentsUnder agents={agents.get(t.id)!} say={setNote} reload={folk.reload} /></td></tr>}
            </Fragment>
          ))}
        </Table>
      </Card>
      {clearing && <ClearDialog ask={clearing} onClose={() => setClearing(null)} onDone={(text) => { setClearing(null); setTicked([]); setNote({ ok: true, text }); void reload(); void folk.reload(); }} />}
      {writing && book && <MessageOwners people={writing} reach={book} onClose={() => setWriting(null)} />}
    </>
  );
}

/** Starts afresh when the filter in the address changes (a menu search result opened from this same page). */
function BusinessesByAddress() {
  const params = useSearchParams();
  const people = params.get("tab") === "people";
  const router = useRouter();
  return (
    <>
      <ListBar testId="show" value={people ? "people" : "businesses"} onPick={(id) => router.replace(`/super-admin/businesses${id === "people" ? "?tab=people" : ""}`)} pills={[{ id: "businesses", label: "Businesses" }, { id: "people", label: "People" }]} />
      {people ? <PeopleList /> : <BusinessesList key={params.get("filter") ?? "all"} />}
    </>
  );
}

export default function BusinessesPage() {
  return (
    <Suspense fallback={<Loading error={null} />}>
      <BusinessesByAddress />
    </Suspense>
  );
}
