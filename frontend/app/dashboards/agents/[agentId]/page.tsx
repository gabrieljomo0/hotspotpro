"use client";

import { sym, localizeAmountString, localizeAmountsInText } from "@/components/dashboard/shared/currency";
import { use, useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Crown,
  X,
  XCircle,
  Smartphone,
  ShieldCheck,
  History,
  Ban,
  CheckCircle2,
  MoreHorizontal,
  Mail,
  AtSign,
  LayoutGrid,
  KeyRound,
  FileText,
  SlidersHorizontal,
  Lock,
  ExternalLink,
  Printer,
  Pencil,
  Link2,
  MessageCircle,
} from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { copyAgentLoginLink } from "@/components/dashboard/agents/agentLink";
import {
  ActionPageLayout,
  NotFoundCard,
} from "@/components/dashboard/shared/ActionPageLayout";
import { DropdownMenuPortal } from "@/components/dashboard/shared/DropdownMenuPortal";
import { ActionsMenu } from "@/components/dashboard/agents/detail/ActionsMenu";
import { AgentNotesCard } from "@/components/dashboard/agents/detail/AgentNotesCard";
import { ApplicationDetails } from "@/components/dashboard/agents/application/ApplicationDetails";
import { AgentChatPanel } from "@/components/chat/AgentMessagesBoard";
import {
  BASE_AGENT_PERMISSIONS,
  PERMISSION_GROUPS,
  countByState,
} from "@/components/dashboard/agents/permissionSchema";
import type { AgentStatus, AgentPermissions } from "@/components/dashboard/shared/types";
import { PermissionSwitch } from "@/components/dashboard/agents/PermissionSwitch";
import { SaveChangesBar } from "@/components/dashboard/shared/SaveChangesBar";
import { ConfirmDialog } from "@/components/dashboard/shared/ConfirmDialog";
import { AgentSalesTab } from "@/components/dashboard/agents/detail/AgentSalesTab";
import { AgentCollectionsPanel } from "@/components/dashboard/agents/detail/AgentCollectionsPanel";
import { RecordCollectionModal } from "@/components/dashboard/agents/detail/RecordCollectionModal";
import { ReprintVouchersModal } from "@/components/dashboard/agents/detail/ReprintVouchersModal";
import { EditAgentModal } from "@/components/dashboard/agents/detail/EditAgentModal";
import { AgentSettingsPanel, AgentSignInRow } from "@/components/dashboard/agents/detail/AgentSettingsPanel";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Panel, Row, Toggle } from "@/components/dashboard/agents/detail/ui";
import { creatorPackageNames } from "@/components/dashboard/agents/agentPackages";
import { AgentActivityTab } from "@/components/dashboard/agents/detail/AgentActivityTab";
import { AgentVouchersTab } from "@/components/dashboard/agents/detail/AgentVouchersTab";
import { ApplyToAgentsButton } from "@/components/dashboard/agents/detail/ApplyToAgentsButton";
import { getAgentSales } from "@/components/agent-portal/salesData";
import { commissionFor } from "@/components/dashboard/agents/commission";
import { PayAgentsDialog } from "@/components/dashboard/payments/PayAgentsDialog";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useMe } from "@/components/dashboard/shared/useMe";
import { VOUCHER_MODES, voucherModeOf } from "@/components/dashboard/agents/agentSettings";
import { batchOrigin } from "@/components/dashboard/agents/voucherOrigin";
import {
  agentLedger,
  agentStats,
  agentStock,
  unsoldVouchers,
} from "@/components/dashboard/agents/agentLedger";
import { agentTitleOf, type Voucher } from "@/components/dashboard/shared/types";

// Seven tabs (Overview = sales and money; Application details = who the agent is). Each holds the parts that belong together (the old tab names still open the right one).
const TABS_SHOWN = [
  { name: "Overview", icon: LayoutGrid, parts: ["Overview", "Approvals", "Sales", "Collections", "Wallet", "Commission", "Wallet & commission", "Sales & money", "Money", "Vouchers"] },
  { name: "Application details", icon: FileText, parts: ["Application", "Details", "Personal info", "Application info"] },
  { name: "Activity", icon: History, parts: ["Activity"] },
  { name: "Access", icon: KeyRound, parts: ["Portal Access", "Devices"] },
  { name: "Settings", icon: SlidersHorizontal, parts: ["Settings", "Limits"] },
  { name: "Permissions", icon: ShieldCheck, parts: ["Permissions"] },
] as const;
const tabKey = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
/** The tab a part (or an old tab name) lives in. */
function tabOf(part: string): string {
  const key = tabKey(part);
  return TABS_SHOWN.find((t) => tabKey(t.name) === key || t.parts.some((p) => tabKey(p) === key))?.name ?? "Overview";
}

/** A heading for the second part of a tab, e.g. "Collections" under Sales. */
function PartTitle({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="mb-3 mt-10 border-t border-line-soft pt-6">
      <h3 className="text-base font-bold text-ink">{children}</h3>
      {note && <p className="text-xs text-muted">{note}</p>}
    </div>
  );
}

const SECONDARY_BTN =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-soft";

const STATUS_COLOR: Record<AgentStatus, string> = {
  Active: "bg-emerald-100 text-emerald-700",
  Suspended: "bg-amber-100 text-amber-700",
  Pending: "bg-blue-100 text-blue-700",
  Deactivated: "bg-red-100 text-red-700",
  Incomplete: "bg-soft text-ink-2",
};

function AgentProfileInner({ agentId }: { agentId: string }) {
  const searchParams = useSearchParams();
  const {
    findAgent,
    agents,
    routers,
    activityLog,
    approvalRequests,
    decideApproval,
    setAgentCommissionRate,
    setAgentMaxResaleMarkup,
    maxAgentCommissionPercent,
    vouchers,
    voucherBatches,
    applicationFiles,
    agentCollections,
    deleteAgentCollection,
    updateAgentAdminDetails,
    setAgentStatus,
    resetAgentPassword,
    resetAgentPin,
    forceLogoutAgent,
    adjustAgentWallet,
    setAgentDeviceStatus,
    dispatchAgentAccess,
    revokeAgentAccess,
    setDefaultAgentLogin,
    setAgentPortalAccess,
    isAgentDashboardLockedForAdmin,
    updateAgentRouter,
    setOwnAgentPermissions,
    updateAgentContactDetails,
    followDefaultPermissions,
    permissionDefaults,
    applyAgentDashboardMode,
    toggleAgentWalletTopUp,
    packages,
    showToast,
    agentPayments,
    businessLocations,
  } = useDashboard();
  const me = useMe();

  const initialTab = searchParams.get("tab");
  const tabFromParam = initialTab ? tabOf(initialTab) : null;
  const agent = findAgent(agentId);

  const [activeTab, setActiveTab] = useState(tabFromParam ?? "Overview");
  const show = (part: string) => tabOf(part) === activeTab;
  // The pop-up windows and confirmations opened from the header buttons.
  const [modal, setModal] = useState<null | "collect" | "reprint" | "edit">(null);
  const [paying, setPaying] = useState(false);
  // This agent's own chat, in a side panel (?chat=1 opens it).
  const [chatOpen, setChatOpen] = useState(searchParams.get("chat") === "1");
  useEffect(() => {
    const openChat = () => setChatOpen(true);
    window.addEventListener("hp-open-agent-chat", openChat);
    return () => window.removeEventListener("hp-open-agent-chat", openChat);
  }, []);
  const [confirm, setConfirm] = useState<null | "suspend" | "activate">(null);
  const [walletAmount, setWalletAmount] = useState("");
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [moreMenuRect, setMoreMenuRect] = useState<DOMRect | null>(null);
  const [walletNote, setWalletNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [commissionDraft, setCommissionDraft] = useState<string | null>(null);
  const [markupDraft, setMarkupDraft] = useState<string | null>(null);
  const [pendingAccessType, setPendingAccessType] = useState<"Permanent" | "Temporary">(
    agent?.accessType ?? "Permanent",
  );
  const [pendingAllowAdminAccess, setPendingAllowAdminAccess] = useState(
    agent?.allowAdminAccess ?? true,
  );
  const [pendingRouterIp, setPendingRouterIp] = useState(agent?.routerIp ?? "");
  // Temporary access: how long, and the end it works out to (end of that day).
  const [accessDays, setAccessDays] = useState("7");
  const [loginEmailDraft, setLoginEmailDraft] = useState<string | null>(null);
  const [accessDate, setAccessDate] = useState("");
  const [nowMs] = useState(() => Date.now());
  const accessEndMs = (() => {
    const d = accessDays === "date" && accessDate ? new Date(`${accessDate}T00:00:00`) : new Date(nowMs + Number(accessDays === "date" ? 7 : accessDays) * 864e5);
    d.setHours(23, 59, 59, 0);
    return d.getTime();
  })();
  const [activePermGroupKey, setActivePermGroupKey] = useState(PERMISSION_GROUPS[0].key);
  const [permDraft, setPermDraft] = useState<AgentPermissions | null>(null);

  if (!agent) {
    return <NotFoundCard message="This agent may have been removed." backHref="/dashboards/agents" />;
  }

  const admin = agents.find((a) => a.id === agent.assignedAdminId);
  const assignedRouter = routers.find((r) => r.ip === agent.routerIp);
  const dashboardLocked = isAgentDashboardLockedForAdmin(agent);
  const priceByPackage = Object.fromEntries(
    packages.map((pkg) => [pkg.name, Number(String(pkg.price ?? "").replace(/[^0-9.]/g, "")) || 0]),
  );

  // Stock, sales and settlement for this agent: vouchers they generated
  // (paid for from their wallet) plus stock you gave them.
  const stock = agentStock(agent.id, vouchers, voucherBatches);
  const stats = agentStats(stock, voucherBatches, agent.id, priceByPackage);
  const agentOwnCollections = agentCollections.filter((collection) => collection.agentId === agent.id);
  const ledger = agentLedger(stock, agentOwnCollections, priceByPackage);
  const unsold = unsoldVouchers(stock);
  // Everything this agent sold (whatever way they got the voucher), for the Sales tab.
  const agentSales = getAgentSales({ ...agent, permissions: { ...agent.permissions, "sales.viewTeam": "Denied" } }, agents, vouchers, voucherBatches, packages);
  const batchById = new Map(voucherBatches.map((b) => [b.id, b]));
  const originOf = (v: Voucher) => (v.batchId ? batchOrigin(batchById.get(v.batchId), agents, routers, businessLocations, me?.name) : undefined);
  const commission = commissionFor(agent.id, agent.commissionRatePercent, agentSales, agentPayments);
  // Payments to this agent and money they paid up front, newest first (collections have their own list).
  const payHistory = [
    ...agentPayments
      .filter((p) => p.agentId === agent.id)
      .map((p) => ({ id: p.id, atMs: p.atMs, amount: p.amount, label: p.kind === "payout" ? "Paid to them" : "Paid up front by them", method: p.method, note: [p.reference, p.note].filter(Boolean).join(" · ") })),
  ].sort((a, b) => b.atMs - a.atMs);

  const agentActivity = activityLog.filter((entry) =>
    entry.message.includes(agent.name),
  );
  const agentApprovals = approvalRequests.filter((r) => r.agentId === agent.id);
  // The application itself is decided in "Application details"; the box at the top lists the other requests.
  const waitingApprovals = agentApprovals.filter((r) => r.type !== "New Agent" && (r.status === "Pending" || r.status === "Under Review"));
  const pendingNewAgentRequest = approvalRequests.find(
    (r) => r.type === "New Agent" && r.agentId === agent.id && (r.status === "Pending" || r.status === "Under Review"),
  );

  return (
    <ActionPageLayout
      eyebrow="Agent profile"
      title={agent.name}
      subtitle={`${agent.agentCode} · ${agentTitleOf(agent)} · ${agent.status}`}
      backHref="/dashboards/agents"
      backLabel="Back to Agent Directory"
      wide
      extraWide
      bare
    >
      {/* Profile header: who the agent is on the left, what you can do on the right. */}
      <header className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between" data-testid="agent-header">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-lg font-black text-on-primary">
            {agent.isDefault ? <Crown size={24} /> : <span>{agent.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "A"}</span>}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-black text-ink md:text-2xl">{agent.name}</h1>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS_COLOR[agent.status as AgentStatus]}`}>{agent.status}</span>
              <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] font-semibold text-ink-2">{agentTitleOf(agent)}</span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="font-mono font-semibold text-ink-2">{agent.agentCode}</span>
              <span className="inline-flex items-center gap-1"><Mail size={12} />{agent.email}</span>
              <span className="inline-flex items-center gap-1"><AtSign size={12} />{agent.username}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingNewAgentRequest && (
            <button
              type="button"
              data-testid="header-approve"
              onClick={() => setActiveTab(tabOf("Application"))}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 size={15} />
              Approve agent
            </button>
          )}
          {!agent.isDefault && (
            <button type="button" onClick={() => setChatOpen(true)} className={SECONDARY_BTN} data-testid="header-message" title={`Chat with ${agent.name} only`}>
              <MessageCircle size={15} />
              Message
            </button>
          )}
          {!dashboardLocked && (
            <Link
              href={`/agent-portal/${agent.id}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Opens the agent's own dashboard in a separate tab"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-on-primary hover:bg-primary-hover"
            >
              Open agent dashboard
              <ExternalLink size={14} />
            </Link>
          )}
          <div className="relative">
            <button
              type="button"
              data-testid="more-actions"
              aria-label="More actions"
              title="More actions"
              onClick={(event) => {
                const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                setMoreMenuRect(rect);
                setMoreMenuOpen((current) => !current);
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-soft"
            >
              <MoreHorizontal size={17} />
            </button>

          {moreMenuOpen && (
            <DropdownMenuPortal
              anchorRect={moreMenuRect}
              onClose={() => setMoreMenuOpen(false)}
              width={220}
            >
              <button
                type="button"
                data-testid="menu-edit"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setModal("edit");
                }}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
              >
                <Pencil size={13} />
                Edit details
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setModal("reprint");
                }}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
              >
                <Printer size={13} />
                Reprint vouchers
              </button>
              <button
                type="button"
                data-testid="agent-copy-link"
                onClick={async () => {
                  setMoreMenuOpen(false);
                  showToast(await copyAgentLoginLink(agent.id, agent.name));
                }}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
              >
                <Link2 size={13} />
                Copy login link
              </button>
              <div className="my-2 border-t border-line-soft" />
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  askConfirm(`Reset ${agent.name}'s password? They'll need to set a new one on next login.`).then((ok) => {
                    if (ok) resetAgentPassword(agent.id);
                  })
                }}
                className="flex w-full px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
              >
                Reset Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  askConfirm(`Reset ${agent.name}'s PIN? A new PIN will be securely issued to them.`).then((ok) => {
                    if (ok) resetAgentPin(agent.id);
                  })
                }}
                className="flex w-full px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
              >
                Reset PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  askConfirm(`Force logout ${agent.name} from every device? They'll need to sign in again everywhere.`).then((ok) => {
                    if (ok) forceLogoutAgent(agent.id);
                  })
                }}
                className="flex w-full px-4 py-2.5 text-left text-sm text-ink-2 hover:bg-soft"
              >
                Force Logout (All Devices)
              </button>
              {!agent.isDefault && agent.status !== "Pending" && <div className="my-2 border-t border-line-soft" />}
              {agent.status === "Active" && !agent.isDefault && (
                <button
                  type="button"
                  data-testid="menu-suspend"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setConfirm("suspend");
                  }}
                  className="flex w-full px-4 py-2.5 text-left text-sm font-semibold text-ink-2 hover:bg-soft"
                >
                  Suspend Agent
                </button>
              )}
              {!agent.isDefault && (agent.status === "Suspended" || agent.status === "Deactivated") && (
                <button
                  type="button"
                  data-testid="menu-activate"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setConfirm("activate");
                  }}
                  className="flex w-full px-4 py-2.5 text-left text-sm font-semibold text-ink-2 hover:bg-soft"
                >
                  Activate Agent
                </button>
              )}
            </DropdownMenuPortal>
          )}
          </div>
        </div>
      </header>

      {/* The tabs, one plain row. */}
      <nav className="mb-6 overflow-x-auto border-b border-line" aria-label="Agent sections" data-testid="agent-tabs">
        <div className="flex min-w-max gap-1">
          {TABS_SHOWN.map(({ name, icon: Icon }) => {
            const active = activeTab === name;
            const badge = name === "Overview" ? waitingApprovals.length : name === "Application details" && pendingNewAgentRequest ? 1 : 0;
            return (
              <button
                type="button"
                key={name}
                onClick={() => setActiveTab(name)}
                aria-current={active ? "page" : undefined}
                className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition ${
                  active ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <Icon size={15} />
                {name}
                {badge > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-bold leading-4 text-white">{badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>

      {show("Approvals") && waitingApprovals.length > 0 && (
        <div className="mb-6 space-y-2 rounded-2xl border-2 border-amber-300 bg-surface p-4" data-testid="approvals-tab">
          <p className="text-sm font-bold text-amber-800">Waiting for you</p>
          {(
            waitingApprovals.map((request) => {
              const waiting = request.status === "Pending" || request.status === "Under Review";
              return (
                <div key={request.id} className="rounded-lg border border-line-soft px-4 py-3" data-testid="approval-item">
                  <p className="text-sm font-semibold text-ink">{request.type} — {request.status}</p>
                  <p className="text-xs text-muted">{localizeAmountsInText(request.summary)}</p>
                  {request.reason && !waiting && <p className="mt-1 text-xs text-muted">Note: {request.reason}</p>}
                  {waiting && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                        placeholder="Reason (shown if you reject — optional)"
                        className="h-9 min-w-[220px] flex-1 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                      />
                      <button
                        type="button"
                        data-testid="approval-approve"
                        onClick={() => decideApproval(request.id, "Approved", rejectReason)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
                      >
                        <CheckCircle2 size={13} />
                        Approve
                      </button>
                      <button
                        type="button"
                        data-testid="approval-reject"
                        onClick={() => decideApproval(request.id, "Rejected", rejectReason)}
                        className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-bold text-ink-2 hover:bg-surface"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {show("Application") && (() => {
        const pendingRequest = approvalRequests.find(
          (r) => r.type === "New Agent" && r.agentId === agent.id && (r.status === "Pending" || r.status === "Under Review"),
        );
        const decidedRequest = approvalRequests.find((r) => r.type === "New Agent" && r.agentId === agent.id && r.decidedAt);
        return (
          <div className="space-y-4" data-testid="application-part">
            {pendingRequest ? (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-amber-300 bg-surface px-5 py-3" data-testid="application-decision">
                <div className="mr-auto">
                  <p className="text-sm font-bold text-ink">Waiting for your decision</p>
                  <p className="text-xs text-muted">Sent {pendingRequest.createdAt}</p>
                </div>
                <input
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                  placeholder="Reason (if you reject)"
                  aria-label="Reason"
                  className="h-9 w-56 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
                <button
                  type="button"
                  onClick={() => decideApproval(pendingRequest.id, "Rejected", rejectReason)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-bold text-red-600 hover:bg-soft"
                >
                  <XCircle size={14} /> Reject
                </button>
                <button
                  type="button"
                  onClick={() => decideApproval(pendingRequest.id, "Approved", rejectReason)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
                >
                  <CheckCircle2 size={14} /> Approve
                </button>
              </div>
            ) : decidedRequest ? (
              <p className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-5 py-3 text-sm" data-testid="application-decision">
                {decidedRequest.status === "Approved" ? <CheckCircle2 size={16} className="text-emerald-600" /> : <XCircle size={16} className="text-red-500" />}
                <span className="font-semibold text-ink">{decidedRequest.status}</span>
                <span className="text-muted">by {decidedRequest.decidedBy} on {decidedRequest.decidedAt}</span>
                {decidedRequest.reason && <span className="italic text-muted">&quot;{decidedRequest.reason}&quot;</span>}
              </p>
            ) : null}

            <ApplicationDetails
              agent={agent}
              everyone={agents}
              files={applicationFiles[agent.id]}
              appliedFrom={assignedRouter ? assignedRouter.name.split(" (")[0] : null}
              lookedAfterBy={admin?.name ?? null}
            />

            <AgentNotesCard
              notes={agent.notes ?? ""}
              onSave={(notes) =>
                updateAgentAdminDetails(agent.id, {
                  name: agent.name,
                  phone: agent.phone ?? "",
                  location: agent.location ?? "",
                  notes,
                })
              }
            />
          </div>
        );
      })()}

      {show("Portal Access") && (() => {
        const ended = agent.accessType === "Temporary" && !!agent.accessUntilMs && agent.accessUntilMs <= nowMs;
        const canSignIn = agent.isDefault ? !!agent.portalLoginEnabled : agent.status === "Active" && agent.portalAccessEnabled !== false && !ended;
        const endText = agent.accessUntilMs ? new Date(agent.accessUntilMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
        const state = agent.isDefault
          ? { bg: "var(--hp-soft, #f5f5f4)", dot: "#737373", title: "Owner profile", text: "Your own agent profile. You can always open its dashboard." }
          : canSignIn
            ? { bg: "#ecfdf3", dot: "#16a34a", title: "Can sign in", text: agent.accessType === "Temporary" && endText ? `Temporary access until ${endText}.` : agent.accessType ? `${agent.accessType} access, given ${agent.accessDispatchedAt}.` : "Signed in with their own login." }
            : { bg: "#fffbeb", dot: "#d97706", title: "Can't sign in", text: ended ? `Temporary access ended ${endText}. Give access again below.` : agent.status === "Pending" ? "Their application is waiting for your decision." : agent.portalAccessEnabled === false ? "Their dashboard is switched off." : agent.accessType ? "Access was taken away." : "Access not given yet." };
        return (
        <div className="space-y-5" data-testid="access-tab">
          {/* Where things stand, with the actions */}
          <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-5 py-4 text-ink" style={{ background: state.bg }} data-testid="access-status">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: state.dot, boxShadow: `0 0 0 4px ${state.dot}33` }} />
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold">{state.title}</p>
              <p className="text-sm text-ink-2">{state.text}</p>
            </div>
            {dashboardLocked && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-700">You can&apos;t open their dashboard</span>}
            <ActionsMenu
              testId="access-actions"
              actions={[
                { label: "Copy login link", icon: <Link2 size={14} />, onClick: async () => showToast(await copyAgentLoginLink(agent.id, agent.name)) },
                { label: "Reset password", icon: <KeyRound size={14} />, onClick: () => void askConfirm(`Reset ${agent.name}'s password? They'll need to set a new one on next login.`).then((ok) => ok && resetAgentPassword(agent.id)) },
                { label: "Reset PIN", icon: <KeyRound size={14} />, onClick: () => void askConfirm(`Reset ${agent.name}'s PIN? A new PIN will be securely issued to them.`).then((ok) => ok && resetAgentPin(agent.id)) },
                { label: "Sign out everywhere", icon: <Ban size={14} />, danger: true, onClick: () => void askConfirm(`Sign ${agent.name} out on every device? They'll need to sign in again everywhere.`).then((ok) => ok && forceLogoutAgent(agent.id)) },
                ...(agent.status === "Active" && !agent.isDefault
                  ? [{ label: "Take access away", icon: <Ban size={14} />, danger: true, onClick: () => void askConfirm(`Take ${agent.name}'s access away? They'll be locked out immediately.`).then((ok) => ok && revokeAgentAccess(agent.id)) }]
                  : []),
              ]}
            />
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Switches" note="Change these any time; they work straight away.">
              <AgentSignInRow agent={agent} />
              <Row testId="agent-dashboard-access" label="Can open their agent dashboard" sub="Turn off to lock them out of it.">
                <Toggle testId="agent-dashboard-access-switch" label="Allow agent dashboard" on={agent.portalAccessEnabled !== false} onChange={() => setAgentPortalAccess(agent.id, agent.portalAccessEnabled === false)} />
              </Row>
              {agent.isDefault && (
                <Row testId="admin-agent-login" label="Sign in with this agent's login" sub="Off by default. You can still open its dashboard from here.">
                  <Toggle testId="admin-agent-login-switch" label="Allow sign-in with the admin agent's login details" on={!!agent.portalLoginEnabled} onChange={() => setDefaultAgentLogin(agent.id, !agent.portalLoginEnabled)} />
                </Row>
              )}
              <Row label="Router" sub="Their vouchers and customers are on this router.">
                <select
                  value={pendingRouterIp}
                  aria-label="Router"
                  onChange={(event) => {
                    setPendingRouterIp(event.target.value);
                    updateAgentRouter(agent.id, event.target.value);
                  }}
                  className="h-9 min-w-[200px] rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus"
                >
                  <option value="" disabled>Select a router</option>
                  {routers.map((router) => (
                    <option key={router.ip} value={router.ip}>{router.name.split(" (")[0]}</option>
                  ))}
                </select>
              </Row>
            </Panel>

            {!agent.isDefault && (
              <Panel title="Give access" note="Choose how long they can use their agent dashboard.">
                <div className="grid gap-3 py-4 sm:grid-cols-2" role="radiogroup" aria-label="Kind of access">
                  {([
                    ["Permanent", "No end date. They keep access until you take it away."],
                    ["Temporary", "Ends by itself on a date you choose. Then they are signed out."],
                  ] as const).map(([kind, about]) => (
                    <button
                      key={kind}
                      type="button"
                      role="radio"
                      aria-checked={pendingAccessType === kind}
                      onClick={() => setPendingAccessType(kind)}
                      className={`rounded-xl border-2 p-3 text-left transition ${pendingAccessType === kind ? "border-primary bg-soft" : "border-line hover:border-line-strong"}`}
                      data-testid={`access-kind-${kind.toLowerCase()}`}
                    >
                      <span className="block text-sm font-bold text-ink">{kind}</span>
                      <span className="block text-xs text-muted">{about}</span>
                    </button>
                  ))}
                </div>
                {pendingAccessType === "Temporary" && (
                  <Row label="Access ends" sub={`On ${new Date(accessEndMs).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}, end of the day.`}>
                    <select value={accessDays} onChange={(e) => setAccessDays(e.target.value)} aria-label="How long" className="h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus" data-testid="access-days">
                      {[["1", "After 1 day"], ["7", "After 1 week"], ["30", "After 30 days"], ["90", "After 3 months"], ["date", "On a date…"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    {accessDays === "date" && (
                      <input type="date" value={accessDate} min={new Date(nowMs).toISOString().slice(0, 10)} onChange={(e) => setAccessDate(e.target.value)} aria-label="End date" className="h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus" />
                    )}
                  </Row>
                )}
                {pendingAccessType === "Permanent" && (
                  <Row label="You can still open their dashboard" sub="Off hands the dashboard over fully: you can't open it any more.">
                    <Toggle label="Allow Admin Access" on={pendingAllowAdminAccess} onChange={setPendingAllowAdminAccess} />
                  </Row>
                )}
                <div className="py-4">
                  <button
                    type="button"
                    onClick={() => {
                      askConfirm(
                        `Give ${agent.name} ${pendingAccessType.toLowerCase()} access${pendingAccessType === "Temporary" ? ` until ${new Date(accessEndMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}?` +
                          (pendingAccessType === "Permanent" && !pendingAllowAdminAccess ? " You will lose access to their dashboard." : ""),
                      ).then((ok) => {
                        if (ok) dispatchAgentAccess(agent.id, pendingAccessType, pendingAccessType === "Temporary" ? true : pendingAllowAdminAccess, pendingAccessType === "Temporary" ? accessEndMs : null);
                      });
                    }}
                    className="h-10 w-full rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover"
                    data-testid="give-access"
                  >
                    Give {pendingAccessType.toLowerCase()} access
                  </button>
                </div>
              </Panel>
            )}
          </div>

          {!agent.isDefault && (
            <Panel title="Their own login" note="They sign in on the agent sign-in page with their email (or phone number) and their own password." testId="own-login">
              <Row label="Email they sign in with" sub={loginEmailDraft !== null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(loginEmailDraft.trim()) ? <span className="font-semibold text-red-600">Enter a valid email.</span> : "Changing it changes how they sign in."}>
                <div className="flex items-center gap-2">
                  <input type="email" value={loginEmailDraft ?? agent.email} onChange={(e) => setLoginEmailDraft(e.target.value)} aria-label="Login email" className="h-9 w-60 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus" data-testid="login-email" />
                  <button
                    type="button"
                    disabled={loginEmailDraft === null || loginEmailDraft.trim() === agent.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(loginEmailDraft.trim())}
                    onClick={() => {
                      updateAgentContactDetails(agent.id, { email: (loginEmailDraft ?? "").trim() });
                      setLoginEmailDraft(null);
                    }}
                    className="h-9 rounded-lg bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                  >
                    Save
                  </button>
                </div>
              </Row>
              <Row label="Can change their own password" sub="From Profile in their agent dashboard, any time they want.">
                <Toggle
                  testId="self-password-switch"
                  label="Can change their own password"
                  on={agent.permissions["settings.changePassword"] === "Allowed"}
                  onChange={(on) => setOwnAgentPermissions(agent.id, { ...agent.permissions, "settings.changePassword": on ? "Allowed" : "Denied" }, agent.allowWalletTopUp)}
                />
              </Row>
              <Row label="Can change their email and contact details" sub="Email, phone, WhatsApp and area, from Profile in their agent dashboard.">
                <Toggle
                  testId="self-profile-switch"
                  label="Can change their email and contact details"
                  on={agent.permissions["settings.editProfile"] === "Allowed"}
                  onChange={(on) => setOwnAgentPermissions(agent.id, { ...agent.permissions, "settings.editProfile": on ? "Allowed" : "Denied" }, agent.allowWalletTopUp)}
                />
              </Row>
            </Panel>
          )}

          <Panel title={`Devices (${agent.devices.length})`} note="Phones and computers they signed in from. Block one to stop it signing in.">
            {agent.devices.length === 0 ? (
              <p className="py-4 text-sm text-faint">They haven&apos;t signed in from any device yet.</p>
            ) : (
              <ul className="grid gap-3 py-4 sm:grid-cols-2 lg:grid-cols-3">
                {agent.devices.map((device) => (
                  <li key={device.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                    <Smartphone size={18} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{device.deviceName}</span>
                      <span className="block truncate text-xs text-muted">{device.browser} · {device.lastActive}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAgentDeviceStatus(agent.id, device.id, device.status === "Active" ? "Blocked" : "Active")}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${device.status === "Active" ? "border border-line text-ink-2 hover:bg-soft" : "bg-red-50 text-red-700 hover:bg-red-100"}`}
                    >
                      {device.status === "Active" ? <><Ban size={13} /> Block</> : <><CheckCircle2 size={13} /> Blocked · Allow</>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        );
      })()}

      {show("Activity") && (
        <AgentActivityTab agentId={agent.id} agentName={agent.name} log={agentActivity} held={stock.held} collections={agentOwnCollections} />
      )}


      {show("Sales") && (
        <AgentSalesTab
          agentId={agent.id}
          agentName={agent.name}
          sales={agentSales}
          held={stock.held}
          batches={voucherBatches}
          routers={routers}
          priceByPackage={priceByPackage}
          rate={agent.commissionRatePercent ?? 0}
          onReprint={() => setModal("reprint")}
          onCollect={() => setModal("collect")}
          originOf={originOf}
          vouchersSummary={(period) => (
            <AgentVouchersTab generated={stock.generated} given={stock.given} sharedCount={stock.sharedCount} priceByPackage={priceByPackage} agentName={agent.name} originOf={originOf} period={period} summaryOnly />
          )}
          moneyCards={agent.isDefault ? [] : [
            { label: "Wallet", value: `${sym()} ${agent.walletBalance.toLocaleString()}`, note: `${sym()} ${stats.prepaidPayments.toLocaleString()} spent on vouchers`, testId: "kpi-wallet" },
            { label: `Commission (${agent.commissionRatePercent}%)`, value: `${sym()} ${commission.earned.toLocaleString()}`, note: `Earned on ${commission.sold} sold`, testId: "kpi-commission-earned" },
            {
              label: "Not yet paid",
              value: `${sym()} ${commission.owed.toLocaleString()}`,
              testId: "kpi-owed",
              note: (
                <button type="button" disabled={commission.owed <= 0} onClick={() => setPaying(true)} className="font-semibold text-ink underline disabled:no-underline disabled:opacity-50" data-testid="pay-commission">
                  {commission.owed > 0 ? "Pay now" : `Paid ${sym()} ${commission.paid.toLocaleString()} so far`}
                </button>
              ),
            },
          ]}
        />
      )}

      {show("Collections") && (
        <h2 className="mb-3 mt-8 text-xs font-bold uppercase tracking-wider text-faint">Money</h2>
      )}
      {show("Collections") && (
        <AgentCollectionsPanel
          agentName={agent.name}
          ledger={ledger}
          collections={agentOwnCollections}
          sharedVouchers={stock.sharedCount}
          hasGivenStock={stock.given.length > 0}
          onRecord={() => setModal("collect")}
          onDelete={deleteAgentCollection}
        />
      )}

      {show("Wallet") && (
        <div className="mt-4 space-y-4" data-testid="wallet-tab">
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel
              title="Wallet"
              info="Add money to their wallet, or enter a minus amount (e.g. -20) to take money out. Every change is kept with its reason."
              note={
                agent.isDefault ? undefined : (
                  <>
                    <span data-testid="wallet-mode"><strong>{VOUCHER_MODES.find((m) => m.value === voucherModeOf(agent))?.label}</strong></span>{" · "}
                    <button type="button" onClick={() => { setActiveTab("Settings"); setTimeout(() => document.querySelector('[data-testid="agent-voucher-mode"]')?.scrollIntoView({ behavior: "smooth", block: "center" }), 150); }} className="font-semibold text-ink hover:underline">Change</button>
                  </>
                )
              }
            >
              <div className="grid gap-3 py-4 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:items-end">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted">Amount ({sym()})</span>
                  <input type="number" value={walletAmount} onChange={(e) => setWalletAmount(e.target.value)} placeholder="e.g. 50 or -20" aria-label="Wallet amount" className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted">Reason</span>
                  <input value={walletNote} onChange={(e) => setWalletNote(e.target.value)} placeholder="Reason for the change" aria-label="Wallet note" className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus" />
                </label>
                <button
                  type="button"
                  disabled={!Number(walletAmount)}
                  onClick={() => {
                    const amount = Number(walletAmount);
                    if (!amount) return;
                    adjustAgentWallet(agent.id, amount, walletNote || "Manual adjustment");
                    setWalletAmount("");
                    setWalletNote("");
                  }}
                  className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                >
                  {Number(walletAmount) < 0 ? "Take money" : "Add money"}
                </button>
              </div>
            </Panel>

            <Panel
              title="Commission"
              note={`Highest allowed: ${maxAgentCommissionPercent}%`}
              info="Their share of each sale, and the bonus added when they top up their wallet (only with the top-up bonus permission)."
            >
              <Row
                label="Commission rate"
                help={(() => { const r = Number(commissionDraft ?? agent.commissionRatePercent) || 0; return `At ${r}%, a ${sym()}10 voucher sold earns them ${sym()}${((10 * r) / 100).toFixed(2)}, and a ${sym()}20 top-up gets ${sym()}${(20 + (20 * r) / 100).toFixed(2)}.`; })()}
                sub={commissionDraft !== null && Number(commissionDraft) > maxAgentCommissionPercent ? <span className="font-semibold text-red-600">Can&apos;t be more than {maxAgentCommissionPercent}%.</span> : commissionDraft !== null && !(Number(commissionDraft) >= 0) ? <span className="font-semibold text-red-600">Enter 0 or more.</span> : undefined}
              >
                <div className="flex items-center gap-2">
                  <input type="number" min={0} max={maxAgentCommissionPercent} value={commissionDraft ?? String(agent.commissionRatePercent)} onChange={(e) => setCommissionDraft(e.target.value)} aria-label="Commission rate" className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus" />
                  <span className="text-sm text-muted">%</span>
                  <button
                    type="button"
                    disabled={commissionDraft === null || commissionDraft.trim() === "" || !(Number(commissionDraft) >= 0) || Number(commissionDraft) === agent.commissionRatePercent || Number(commissionDraft) > maxAgentCommissionPercent}
                    onClick={() => {
                      setAgentCommissionRate(agent.id, Number(commissionDraft));
                      setCommissionDraft(null);
                    }}
                    className="h-9 rounded-lg bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                  >
                    Save
                  </button>
                </div>
              </Row>
              <Row
                label="Highest they may add when reselling"
                help="How much above a package's price this agent may charge customers. They see this rule on their dashboard. Leave empty for no limit."
                sub={agent.maxResaleMarkupPercent === null ? "No limit" : `Now ${agent.maxResaleMarkupPercent}% at most`}
              >
                <div className="flex items-center gap-2">
                  <input type="number" min={0} value={markupDraft ?? (agent.maxResaleMarkupPercent === null ? "" : String(agent.maxResaleMarkupPercent))} onChange={(e) => setMarkupDraft(e.target.value)} placeholder="No limit" aria-label="Maximum markup" className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus" />
                  <span className="text-sm text-muted">%</span>
                  <button
                    type="button"
                    disabled={markupDraft === null || (markupDraft.trim() === "" ? agent.maxResaleMarkupPercent === null : Number(markupDraft) === agent.maxResaleMarkupPercent)}
                    onClick={() => {
                      setAgentMaxResaleMarkup(agent.id, markupDraft?.trim() === "" ? null : Number(markupDraft));
                      setMarkupDraft(null);
                    }}
                    className="h-9 rounded-lg bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                  >
                    Save
                  </button>
                </div>
              </Row>
            </Panel>
          </div>

          {!agent.isDefault && (
            <Panel
              title="Payments"
              info="Commission paid to them and money they paid up front. Collections are in their own card above."
              action={<Link href="/dashboards/payments/agents" className="text-xs font-semibold text-ink hover:underline">All agent payments →</Link>}
              testId="money-history"
            >
              {payHistory.length === 0 ? (
                <p className="py-4 text-sm text-muted">Nothing yet.</p>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {payHistory.slice(0, 15).map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm">
                      <span className="w-24 shrink-0 text-xs text-muted">{new Date(m.atMs).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${m.label === "Paid to them" ? "bg-violet-50 text-violet-700" : "bg-emerald-50 text-emerald-700"}`}>{m.label}</span>
                      <span className="text-xs text-ink-2">{m.method}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted">{m.note}</span>
                      <span className="font-bold text-ink">{sym()} {m.amount.toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      )}

      {show("Settings") && <AgentSettingsPanel agent={agent} />}

      {show("Permissions") && (() => {
        const activePermGroup = PERMISSION_GROUPS.find((g) => g.key === activePermGroupKey) ?? PERMISSION_GROUPS[0];
        const midpoint = Math.ceil(activePermGroup.permissions.length / 2);
        const leftColumn = activePermGroup.permissions.slice(0, midpoint);
        const rightColumn = activePermGroup.permissions.slice(midpoint);
        const savedPermissions = agent!.permissions;
        const displayedPermissions = permDraft ?? savedPermissions;
        const changedKeys = permDraft
          ? Object.keys(permDraft).filter((key) => permDraft[key] !== savedPermissions[key])
          : [];

        function togglePermission(permissionKey: string) {
          if (BASE_AGENT_PERMISSIONS.includes(permissionKey)) return;
          const current = displayedPermissions[permissionKey] ?? "Denied";
          setPermDraft({
            ...displayedPermissions,
            [permissionKey]: current === "Allowed" ? "Denied" : "Allowed",
          });
        }

        function renderPermCheckbox(permission: { key: string; label: string }) {
          const isBase = BASE_AGENT_PERMISSIONS.includes(permission.key);
          return (
            <PermissionSwitch
              key={permission.key}
              label={permission.label}
              allowed={isBase || displayedPermissions[permission.key] === "Allowed"}
              locked={isBase}
              testId={`perm-${permission.key}`}
              onToggle={() => togglePermission(permission.key)}
            />
          );
        }

        // One switch for "this agent runs their users like the admin does".
        const FULL_USER_KEYS = ["users.view", "users.edit", "users.block", "users.viewSessions", "users.terminateOwn", "users.terminateOther"];
        const fullUserControl = FULL_USER_KEYS.every((key) => displayedPermissions[key] === "Allowed");
        function toggleFullUserControl() {
          const next: AgentPermissions = { ...displayedPermissions };
          FULL_USER_KEYS.forEach((key) => {
            if (!BASE_AGENT_PERMISSIONS.includes(key)) next[key] = fullUserControl ? "Denied" : "Allowed";
          });
          setPermDraft(next);
        }

        const MODES = [
          { value: "viewOnly", label: "Viewer only", about: "Can look, can't create or edit anything." },
          { value: "voucherCreator", label: "Voucher creator", about: "Only makes and sells vouchers, from the packages you pick." },
          { value: "custom", label: "Custom", about: "Whatever you allow below." },
        ] as const;
        const isOwn = permissionDefaults?.own.includes(agent!.id);
        const allowedCount = countByState(displayedPermissions, "Allowed");
        const totalCount = Object.keys(displayedPermissions).length;

        return (
          <div className="space-y-4" data-testid="permissions-tab">
            {agent!.isDefault ? (
              <Panel title="Permissions" note="This is the account owner.">
                <p className="flex items-center gap-2 py-4 text-sm text-ink-2">
                  <Lock size={16} className="shrink-0 text-muted" />
                  All {totalCount} permissions are always on for the owner, so the main dashboard never loses access. This can&apos;t be changed.
                </p>
              </Panel>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-soft px-4 py-2.5 text-sm">
                  {isOwn ? (
                    <>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Own permissions</span>
                      <button type="button" data-testid="follow-all" onClick={() => { followDefaultPermissions(agent!.id); setPermDraft(null); }} className="font-semibold text-ink hover:underline">
                        Use the permissions for all agents again
                      </button>
                    </>
                  ) : (
                    <span className="flex items-center gap-1.5 text-ink-2">
                      Follows the permissions for all agents
                      <InfoTip label="About shared permissions">Saving anything here gives {agent!.name} permissions of their own; the permissions for all agents stop changing them.</InfoTip>
                    </span>
                  )}
                  <span className="ml-auto flex flex-wrap items-center gap-3">
                    <ApplyToAgentsButton from={agent!} what="permissions" disabled={changedKeys.length > 0} />
                    <Link href="/dashboards/agents?tab=settings" className="font-semibold text-ink hover:underline">
                      Permissions for all agents →
                    </Link>
                  </span>
                </div>

                <Panel
                    title="Starting point"
                    info="Each one sets all their permissions at once. Pick Custom to choose each one below."
                    action={
                      <span className="text-right" data-testid="perm-allowed-count">
                        <span className="text-lg font-black tabular-nums text-ink">{allowedCount}</span>
                        <span className="text-xs font-semibold text-muted"> of {totalCount} allowed</span>
                      </span>
                    }
                  >
                    <label className="my-3 flex cursor-pointer items-center justify-between gap-4 rounded-xl border-2 border-line px-4 py-3" data-testid="ready-to-work">
                      <span>
                        <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
                          Ready to work
                          <InfoTip label="About Ready to work">
                            Everything a normal agent needs, with nothing for you to set up: make, sell and print vouchers from their packages, add and look after their customers, record cash and mobile money, see their own sales and reports, answer support tickets and manage their own profile. New agents start with this on. Turn it off to limit them, or change single permissions below.
                          </InfoTip>
                        </span>
                        <span className="block text-xs text-muted">
                          {agent!.dashboardMode === "standard" ? `${agent!.name} can use their dashboard fully.` : "Off: they only have what is chosen below."}
                        </span>
                      </span>
                      <Toggle
                        label="Ready to work"
                        on={agent!.dashboardMode === "standard"}
                        onChange={(v) => {
                          setPermDraft(null);
                          applyAgentDashboardMode(agent!.id, v ? "standard" : "custom");
                        }}
                      />
                    </label>
                    <div role="radiogroup" aria-label="Starting point" className="grid gap-2 pb-3 sm:grid-cols-3">
                      {MODES.map((m) => (
                        <button
                          key={m.value}
                          type="button"
                          role="radio"
                          aria-checked={agent!.dashboardMode === m.value}
                          onClick={() => {
                            setPermDraft(null);
                            applyAgentDashboardMode(agent!.id, m.value);
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-left ${agent!.dashboardMode === m.value ? "border-focus bg-tint" : "border-line hover:bg-soft"}`}
                        >
                          <span className="block text-sm font-bold text-ink">{m.label}</span>
                          <span className="block text-xs text-muted">{m.about}</span>
                        </button>
                      ))}
                    </div>
                    <Row label="Can top up their own wallet" help="Works with any starting point.">
                      <Toggle label="Allow wallet top-up" on={!!agent!.allowWalletTopUp} onChange={() => toggleAgentWalletTopUp(agent!.id)} />
                    </Row>
                    {agent!.dashboardMode === "voucherCreator" && (
                      <div className="border-t border-line-soft py-3" data-testid="creator-packages">
                        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
                          Packages they can make vouchers from
                          <InfoTip label="About their packages">Pick one or more. With &quot;All&quot; they use every package they can see. With just one, it is picked for them.</InfoTip>
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {(() => {
                            const chosen = creatorPackageNames(agent!) ?? [];
                            const set = (names: string[]) => applyAgentDashboardMode(agent!.id, "voucherCreator", undefined, names);
                            const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-focus bg-tint text-ink" : "border-line text-muted hover:bg-soft hover:text-ink"}`;
                            return (
                              <>
                                <button type="button" aria-pressed={chosen.length === 0} onClick={() => set([])} className={chip(chosen.length === 0)}>
                                  All
                                </button>
                                {packages.filter((pkg) => pkg.status === "Active" || chosen.includes(pkg.name)).map((pkg) => {
                                  const on = chosen.includes(pkg.name);
                                  return (
                                    <button
                                      key={pkg.id}
                                      type="button"
                                      aria-pressed={on}
                                      onClick={() => set(on ? chosen.filter((n) => n !== pkg.name) : [...chosen, pkg.name])}
                                      className={chip(on)}
                                    >
                                      {pkg.name} · {localizeAmountString(pkg.price)}
                                    </button>
                                  );
                                })}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    )}
                  </Panel>


                <section className="overflow-hidden rounded-2xl border border-line bg-surface">
                  <div className="flex flex-wrap gap-2 border-b border-line px-4 py-3" data-testid="perm-groups">
                    {PERMISSION_GROUPS.map((group) => {
                      const groupAllowed = group.permissions.filter((p) => displayedPermissions[p.key] === "Allowed").length;
                      const active = activePermGroupKey === group.key;
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => setActivePermGroupKey(group.key)}
                          className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? "border-focus bg-tint text-ink" : "border-line text-muted hover:bg-soft hover:text-ink"}`}
                        >
                          {group.label}
                          <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${groupAllowed === group.permissions.length ? "bg-emerald-100 text-emerald-700" : groupAllowed === 0 ? "bg-soft text-faint" : "bg-amber-100 text-amber-800"}`}>
                            {groupAllowed}/{group.permissions.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">{activePermGroup.label}</p>
                      <div className="flex gap-2 text-xs font-semibold">
                        {(["Allowed", "Denied"] as const).map((to) => (
                          <button
                            key={to}
                            type="button"
                            data-testid={`perm-group-${to === "Allowed" ? "all" : "none"}`}
                            onClick={() => {
                              const next: AgentPermissions = { ...displayedPermissions };
                              activePermGroup.permissions.forEach((p) => {
                                if (!BASE_AGENT_PERMISSIONS.includes(p.key)) next[p.key] = to;
                              });
                              setPermDraft(next);
                            }}
                            className="rounded-lg border border-line px-3 py-1.5 text-ink-2 hover:bg-soft"
                          >
                            {to === "Allowed" ? "Allow all here" : "Turn all off here"}
                          </button>
                        ))}
                      </div>
                    </div>
                    {activePermGroup.key === "users" && (
                      <div className="mb-3 rounded-xl border border-line bg-soft px-4">
                        <PermissionSwitch strong label="Full control over users (same as admin)" allowed={fullUserControl} testId="perm-full-user-control" onToggle={toggleFullUserControl} />
                      </div>
                    )}
                    <div className="grid gap-x-8 sm:grid-cols-2">
                      <div className="divide-y divide-line-soft">{leftColumn.map(renderPermCheckbox)}</div>
                      <div className="divide-y divide-line-soft">{rightColumn.map(renderPermCheckbox)}</div>
                    </div>
                  </div>
                </section>

                <SaveChangesBar
                  dirty={changedKeys.length > 0}
                  changeCount={changedKeys.length}
                  onSave={() => {
                    setOwnAgentPermissions(agent!.id, { ...savedPermissions, ...permDraft }, agent!.allowWalletTopUp);
                    setPermDraft(null);
                  }}
                  onDiscard={() => setPermDraft(null)}
                  confirmMessage={`This updates ${agent!.name}'s permissions directly — they'll immediately gain or lose access to the ${changedKeys.length} permission${changedKeys.length === 1 ? "" : "s"} you changed.`}
                />
              </>
            )}
          </div>
        );
      })()}

      {show("Limits") && <PartTitle>Limits</PartTitle>}
      {show("Limits") && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(agent.limits).map(([key, value]) => (
            <div key={key} className="rounded-xl border border-line bg-surface p-4">
              <p className="text-xs capitalize text-muted">
                {key.replace(/([A-Z])/g, " $1")}
              </p>
              <p className="text-lg font-black text-ink">{value}</p>
            </div>
          ))}
          <Link href="/dashboards/agents/limits" className="inline-flex items-center text-sm font-semibold text-ink hover:underline">
            Edit limits →
          </Link>
        </div>
      )}




      {modal === "collect" && (
        <RecordCollectionModal
          agentId={agent.id}
          agentName={agent.name}
          currentBalance={ledger.balance}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setActiveTab(tabOf("Sales"));
            setTimeout(() => document.getElementById("collection-history")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
          }}
        />
      )}
      {paying && <PayAgentsDialog queue={[{ agent, owed: commission.owed }]} onClose={() => setPaying(false)} />}
      {chatOpen && !agent.isDefault && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onMouseDown={(e) => e.target === e.currentTarget && setChatOpen(false)} role="dialog" aria-label={`Chat with ${agent.name}`}>
          <div className="flex h-full w-full max-w-md flex-col bg-surface shadow-xl" data-testid="agent-chat-drawer">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-bold text-ink">Messages with {agent.name} {agent.phone && <span className="ml-1 text-xs font-normal text-muted">{agent.phone}</span>}</p>
              <button type="button" onClick={() => setChatOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink">
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <AgentChatPanel agent={agent} bare />
            </div>
          </div>
        </div>
      )}
      {modal === "reprint" && (
        <ReprintVouchersModal agentId={agent.id} agentName={agent.name} unsold={unsold} onClose={() => setModal(null)} />
      )}
      {modal === "edit" && <EditAgentModal agent={agent} onClose={() => setModal(null)} />}

      <ConfirmDialog
        open={confirm === "suspend"}
        title="Suspend this agent?"
        subtitle={agent.name}
        confirmLabel="Yes, suspend agent"
        points={[
          `${agent.name} loses access to the agent portal straight away and is told by message.`,
          "If they try to sign in they're told to contact you to get their access back.",
          "Their vouchers, sales, collections and wallet are all kept exactly as they are.",
          "You can activate them again any time from More Actions.",
        ]}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setAgentStatus(agent.id, "Suspended");
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        open={confirm === "activate"}
        title="Activate this agent?"
        subtitle={agent.name}
        confirmLabel="Yes, activate agent"
        points={[
          `${agent.name} gets their access back and is told straight away.`,
          "Everything they had — vouchers, sales, collections — is as they left it.",
        ]}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setAgentStatus(agent.id, "Active");
          setConfirm(null);
        }}
      />
    </ActionPageLayout>
  );
}

export default function AgentProfilePage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);
  return (
    <Suspense fallback={null}>
      <AgentProfileInner agentId={agentId} />
    </Suspense>
  );
}
