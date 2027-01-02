"use client";

// Everything about agents/resellers: the agent list, approval requests,
// message templates + log, commission settings, and every action that can
// be taken on an agent (create, approve, suspend, adjust wallet, dispatch
// access, permissions, limits, and so on).
//
// showToast/logActivity are passed in (from useNotifications). packages
// and routers are also passed in since a couple of functions need to read
// them (checking a package's price, or a router's name) without this hook
// owning that state itself.

import { showNewPassword } from "../agents/newPassword";
import type { AgentPayment } from "../agents/agentLedger";
import { sym } from "@/components/dashboard/shared/currency";
import { useEffect, useState, useRef } from "react";
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, settingsOf } from "../agents/agentSettings";
import {
  emailProblem,
  freeUsername,
  generateTemporaryPassword,
  normalizeUsername,
  usernameProblem,
  validateNewAgent,
  type NewAgentErrors,
  type NewAgentInput,
} from "../agents/agentSignup";
import type { AgentSettings, AgentTitle } from "../shared/types";
import { buildAgentEmail, type AgentEmailKind } from "../agents/agentEmails";
import { isSampleId } from "../agents/application/sampleApplications";
import { usePersistedState } from "./usePersistedState";

/** Agents -> Agent Settings -> Permissions. `own`: agents who keep their own permissions. */
export type AgentPermissionDefaults = { permissions: AgentPermissions; allowWalletTopUp: boolean; own: string[] };
/** Agents -> Agent Settings -> Settings. `prepaid`: agents pay for vouchers up front. `own`: agents with their own settings. */
export type AgentSettingsDefaults = { settings: AgentSettings; prepaid: boolean; own: string[] };
/** Kept per agent when settings for all agents are saved. */
const PERSONAL_SETTINGS = ["notifyEmailOverride", "notifyPhoneOverride", "payoutNotes", "summarySms", "summaryWhatsapp"] as const;

import { defaultPermissionsForRole, PERMISSION_PRESETS, BASE_AGENT_PERMISSIONS, SELF_SERVICE_PERMISSIONS, READY_TO_WORK_PERMISSIONS } from "../agents/permissionSchema";
import { DEFAULT_AGENT_ID } from "./utils";
import { creatorPackageNames, isAgentProfileComplete } from "../agents/agentPackages";
import type {
  AgentProfile,
  AgentRole,
  AgentStatus,
  AgentPermissions,
  AgentLimits,
  AgentDevice,
  AgentMessageTemplates,
  AgentEmail,
  AgentMessageTrigger,
  ApprovalRequest,
  ApprovalType,
  CommissionSettings,
  Package,
} from "../shared/types";
import { routers as initialRoutersData, type RouterInfo } from "../data/dashboard-data";

export const initialAgents: AgentProfile[] = [
  {
    id: DEFAULT_AGENT_ID,
    agentCode: "AGT-0001",
    name: "Owner",
    email: "",
    username: "owner",
    role: "Owner",
    status: "Active",
    isDefault: true,
    createdAt: "01 Jan 2026",
    routerIp: initialRoutersData[0]?.ip ?? null,
    assignedAdminId: null,
    lastLogin: "Never",
    walletBalance: 0,
    pendingCommission: 0,
    earnedCommission: 0,
    commissionRatePercent: 0,
    limits: {
      dailySalesLimit: 0,
      dailyVoucherLimit: 0,
      maxDevices: 10,
      maxConcurrentSessions: 100,
      creditLimit: 0,
      refundLimit: 0,
    },
    // Filled in as agents sign in (the server records each phone or computer).
    devices: [],
    permissions: defaultPermissionsForRole("Owner"),
    riskFlag: false,
    requiresWalletFunding: false,
    appliedViaPortal: false,
    phone: null,
    idFrontFileName: null,
    idBackFileName: null,
    faceCaptureFileName: null,
    whatsapp: null,
    location: null,
    ghanaCardNumber: null,
    dateOfBirth: null,
    profileVerified: true,
    hasChangedDefaultPassword: true,
    // The owner signs in with their own account, never with this row.
    password: null,
    maxResaleMarkupPercent: 5,
    resaleRuleAcknowledged: true,
    accessType: "Permanent",
    accessDispatchedAt: "01 Jan 2026",
    allowAdminAccess: true,
    allowWalletTopUp: false,
    dashboardMode: "custom",
    defaultPackageName: null,
  },
];

const initialApprovalRequests: ApprovalRequest[] = [];

const initialCommissionSettings: CommissionSettings = {
  enabled: false,
  ratePercent: 10,
};



export function useAgentState(
  showToast: (message: string) => void,
  logActivity: (category: "Agent" | "Settings", message: string) => void,
  packages: Package[],
  routers: RouterInfo[],
  getPermissionsForRole?: (role: AgentRole) => AgentPermissions,
) {

  const [commissionSettings, setCommissionSettings] =
    usePersistedState<CommissionSettings>("commissionSettings", initialCommissionSettings);

  // The policy ceiling on any individual agent's commission rate below —
  // e.g. admin sets this to 5, meaning no agent's rate can be set above
  // 5% no matter what, keeping what agents effectively earn on a deposit
  // (and by extension what they should be charging customers) in check.
  const [maxAgentCommissionPercent, setMaxAgentCommissionPercent] = usePersistedState<number>(
    "maxAgentCommissionPercent",
    5,
  );

  function updateMaxAgentCommissionPercent(percent: number) {
    const clamped = Math.max(0, Math.min(100, percent));
    setMaxAgentCommissionPercent(clamped);
    showToast(`Maximum agent commission rate set to ${clamped}%.`);
    logActivity("Settings", `Set the maximum allowed agent commission rate to ${clamped}%.`);
  }

  // Admin sets what ONE agent's rate is, capped at the ceiling above —
  // can't accidentally (or deliberately) hand out more than policy allows.
  function setAgentCommissionRate(id: string, ratePercent: number) {
    const agent = findAgent(id);
    if (!agent) return;
    if (ratePercent > maxAgentCommissionPercent) {
      showToast(
        `${ratePercent}% is above the platform maximum of ${maxAgentCommissionPercent}%. Raise the maximum first if you really need this.`,
      );
      return;
    }
    const clamped = Math.max(0, ratePercent);
    setAgents((current) =>
      current.map((a) => (a.id === id ? { ...a, commissionRatePercent: clamped } : a)),
    );
    showToast(`${agent.name}'s commission rate set to ${clamped}%.`);
    logActivity("Agent", `Set commission rate for agent "${agent.name}" to ${clamped}%.`);
  }

  // The most this agent may charge a customer above a package's base
  // price when reselling it. null clears the cap entirely -- nothing is
  // enforced until admin sets one.
  function setAgentMaxResaleMarkup(id: string, percent: number | null) {
    const agent = findAgent(id);
    if (!agent) return;
    const clamped = percent === null ? null : Math.max(0, percent);
    setAgents((current) =>
      current.map((a) => (a.id === id ? { ...a, maxResaleMarkupPercent: clamped } : a)),
    );
    showToast(
      clamped === null
        ? `Resale markup cap removed for ${agent.name} -- no limit enforced.`
        : `${agent.name} can now charge at most ${clamped}% above a package's base price.`,
    );
    logActivity(
      "Agent",
      clamped === null
        ? `Removed the resale markup cap for agent "${agent.name}".`
        : `Set agent "${agent.name}"'s resale markup cap to ${clamped}%.`,
    );
  }

  function acknowledgeResaleRule(id: string) {
    setAgents((current) =>
      current.map((a) => (a.id === id ? { ...a, resaleRuleAcknowledged: true } : a)),
    );
  }

  const [agents, setAgents] = usePersistedState<AgentProfile[]>("agents", initialAgents);
  // Older copies came with a made-up "Owner's MacBook Pro" device and a "Just now" login: take them out.
  const madeUp = (d: AgentDevice) => d.id === "dev-admin-1" && d.deviceName === "Owner's MacBook Pro";
  useEffect(() => {
    if (!agents.some((a) => a.devices?.some(madeUp) || (a.isDefault && a.lastLogin === "Just now"))) return;
    setAgents((current) =>
      current.map((a) => ({
        ...a,
        devices: (a.devices ?? []).filter((d) => !madeUp(d)),
        lastLogin: a.isDefault && a.lastLogin === "Just now" ? "Never" : a.lastLogin,
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents]);
  // Wallet top-ups agents paid and payments you made to agents (Payment → Agent payments).
  const [agentPayments, setAgentPayments] = usePersistedState<AgentPayment[]>("agentPayments", []);
  // Agents -> Agent Settings -> Permissions: one set for all agents, plus the agents given their own.
  const [permissionDefaults, setPermissionDefaults] = usePersistedState<AgentPermissionDefaults | null>("agentPermissionDefaults", null);
  const [settingsDefaults, setSettingsDefaults] = usePersistedState<AgentSettingsDefaults | null>("agentSettingsDefaults", null);
  /** What a new agent starts with: "Ready to work". (There are no all-agents permissions any more; use Apply to other agents.) */
  const startingPermissions = (role: AgentRole) =>
    role === "Owner"
      ? (getPermissionsForRole ?? defaultPermissionsForRole)(role)
      : { ...READY_TO_WORK_PERMISSIONS };
  /** "standard" (Ready to work) when the starting permissions are exactly that set. */
  /** The kind of agent these permissions make: one of the ready-made ones, else "custom". */
  const startingMode = (permissions: AgentPermissions): AgentProfile["dashboardMode"] => {
    const same = (set: AgentPermissions) => Object.keys(set).every((k) => permissions[k] === set[k]);
    return same(READY_TO_WORK_PERMISSIONS) ? "standard" : same(PERMISSION_PRESETS["Read Only"]) ? "viewOnly" : same(buildVoucherCreatorPermissions()) ? "voucherCreator" : "custom";
  };

  /** Record money you paid an agent. */
  function recordAgentPayout(input: { agentId: string; amount: number; method: string; reference: string; note: string; atMs: number }) {
    const agent = agents.find((a) => a.id === input.agentId);
    if (!agent) return showToast("Choose an agent.");
    if (!Number.isFinite(input.amount) || input.amount <= 0) return showToast("Enter an amount greater than 0.");
    const entry: AgentPayment = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      agentId: input.agentId,
      kind: "payout",
      amount: Math.round(input.amount * 100) / 100,
      method: input.method,
      reference: input.reference.trim(),
      note: input.note.trim(),
      atMs: input.atMs,
      recordedBy: "Admin",
    };
    setAgentPayments((current) => [entry, ...current]);
    showToast(`${sym()} ${entry.amount.toFixed(2)} paid to ${agent.name} recorded.`);
    logActivity("Agent", `Recorded a ${sym()} ${entry.amount.toFixed(2)} payment (${entry.method}) to agent "${agent.name}".`);
  }
  // Which applications the admin has already been told about (by the
  // dashboard pop-up) or has looked at on the Applications tab — so the
  // pop-up only appears for ones they haven't seen. Saved, so it survives
  // a reload and is shared between tabs.
  const [notifiedApplicationIds, setNotifiedApplicationIds] = usePersistedState<string[]>(
    "notifiedApplications",
    [],
  );

  function markApplicationsNotified(ids: string[]) {
    if (ids.length === 0) return;
    setNotifiedApplicationIds((current) => {
      const next = new Set(current);
      ids.forEach((id) => next.add(id));
      return next.size === current.length ? current : Array.from(next).slice(-500);
    });
  }

  const [approvalRequests, setApprovalRequests] = usePersistedState<ApprovalRequest[]>("approvalRequests", 
    initialApprovalRequests,
  );
  const [currentAgentId, setCurrentAgentId] = useState(DEFAULT_AGENT_ID);

  const [messageTemplates, setMessageTemplates] = useState<AgentMessageTemplates>({
    Applied: "Hi {name}, thanks for applying to become an agent with HotspotPro! We've received your application and will review it shortly.",
    Approved: "Hi {name}, great news — your agent application has been approved! You can now log in and start selling vouchers.",
    Suspended: "Hi {name}, your agent account has been temporarily suspended. Please contact support for more information.",
  });

  function toggleWalletFundingRequirement(agentId: string) {
    setAgents((current) =>
      current.map((agent) =>
        agent.id === agentId
          ? { ...agent, requiresWalletFunding: !agent.requiresWalletFunding }
          : agent,
      ),
    );
    const agent = findAgent(agentId);
    const next = !agent?.requiresWalletFunding;
    showToast(
      `${agent?.name ?? "Agent"} ${next ? "must now load their wallet" : "can now generate vouchers freely"} before creating vouchers.`,
    );
    logActivity(
      "Agent",
      `${next ? "Enabled" : "Disabled"} wallet-funding requirement for ${agent?.name ?? agentId}.`,
    );
  }

  function getMaxAffordableVouchers(agentId: string, packageName: string) {
    const agent = findAgent(agentId);
    if (!agent || !agent.requiresWalletFunding) return null;

    const pkg = packages.find((p) => p.name === packageName);
    const price = pkg ? Number(String(pkg.price ?? "").replace(/[^0-9.]/g, "")) || 0 : 0;
    if (price <= 0) return null;

    return Math.floor(agent.walletBalance / price);
  }

  function inviteManagerToSite(requestingAgentId: string, name: string, email: string) {
    const requester = agents.find((a) => a.id === requestingAgentId);
    if (!requester) return null;

    if (requester.permissions["agentManagement.inviteManager"] !== "Allowed") {
      showToast("Your admin hasn't enabled manager invites for your account yet.");
      return null;
    }

    const newManager = addAgent(name, email, "Manager", requester.routerIp);
    setAgents((current) =>
      current.map((a) => (a.id === newManager.id ? { ...a, assignedAdminId: requester.id } : a)),
    );
    showToast(`Invited ${name} as a manager — pending admin approval.`);
    logActivity("Agent", `${requester.name} invited ${name} as a manager, pending approval.`);
    return newManager;
  }

  function findAgent(id: string) {
    return agents.find((agent) => agent.id === id);
  }

  // The ID photos and selfie from a captive-portal application. Kept under their
  // own saved key ("applicationFiles", where the captive portal saves them) — pictures are large, and if the browser ever runs out of
  // room they must not take the agents list down with them.
  const [applicationFiles, setApplicationFiles] = usePersistedState<
    Record<string, { idFront?: string; idBack?: string; face?: string }>
  >("applicationFiles", {});

  // Emails written for agents, waiting for the admin to send them from Gmail.
  const [agentEmails, setAgentEmails] = usePersistedState<AgentEmail[]>("agentEmails", []);

  function queueAgentEmail(agent: AgentProfile, kind: AgentEmailKind, password: string | null) {
    const built = buildAgentEmail({
      kind,
      name: agent.name,
      email: agent.email,
      username: agent.username,
      password,
      agentId: agent.id,
      origin: typeof window !== "undefined" ? window.location.origin : "",
    });
    const entry: AgentEmail = {
      id: `email-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      agentId: agent.id,
      agentName: agent.name,
      kind,
      ...built,
      createdAt: new Date().toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      openedAt: null,
    };
    setAgentEmails((current) => [entry, ...current]);
    logActivity("Agent", `Prepared a "${kind === "Applied" ? "application received" : "approved"}" email for ${agent.name} (${agent.email}).`);
  }

  function markAgentEmailOpened(id: string) {
    const openedAt = new Date().toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    setAgentEmails((current) => current.map((email) => (email.id === id ? { ...email, openedAt } : email)));
  }

  function removeSampleApplications() {
    setAgents((current) => current.filter((agent) => !isSampleId(agent.id)));
    setApprovalRequests((current) => current.filter((request) => !isSampleId(request.id)));
    setApplicationFiles((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !isSampleId(id))),
    );
    setAgentEmails((current) => current.filter((email) => !isSampleId(email.agentId)));
    showToast("Sample applications removed.");
  }

  function addAgent(
    name: string,
    email: string,
    role: AgentRole,
    routerIp: string | null = null,
    extra?: {
      phone?: string;
      whatsapp?: string;
      location?: string;
      password?: string;
      appliedViaPortal?: boolean;
      idFrontFileName?: string;
      idBackFileName?: string;
      faceCaptureFileName?: string;
      // What they chose on the form (used if free), and compressed pictures.
      username?: string;
      idFrontImage?: string;
      idBackImage?: string;
      faceCaptureImage?: string;
    },
  ) {
    const nextCode = nextAgentCode();

    const startPerms = startingPermissions(role);
    const newAgent: AgentProfile = {
      id: `agent-${Date.now()}`,
      agentCode: nextCode,
      name,
      email,
      // The username the applicant chose; if it's missing or taken, one made
      // from their email instead.
      username:
        extra?.username && !usernameProblem(extra.username, agents)
          ? normalizeUsername(extra.username)
          : freeUsername(email.split("@")[0], agents),
      role,
      status: "Pending",
      isDefault: false,
      createdAt: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      routerIp,
      assignedAdminId: null,
      lastLogin: "Never",
      walletBalance: 0,
      pendingCommission: 0,
      earnedCommission: 0,
      // New agents start at 5%, never above the platform maximum; you can
      // change it for them any time from their Commission tab.
      commissionRatePercent: Math.min(5, maxAgentCommissionPercent),
      limits: {
        dailySalesLimit: 500,
        dailyVoucherLimit: 100,
        maxDevices: 2,
        maxConcurrentSessions: 10,
        creditLimit: 0,
        refundLimit: 20,
      },
      devices: [],
      permissions: startPerms,
      riskFlag: false,
      requiresWalletFunding: true,
      appliedViaPortal: extra?.appliedViaPortal ?? false,
      phone: extra?.phone ?? null,
      idFrontFileName: extra?.idFrontFileName ?? null,
      idBackFileName: extra?.idBackFileName ?? null,
      faceCaptureFileName: extra?.faceCaptureFileName ?? null,
      whatsapp: extra?.whatsapp ?? null,
      location: extra?.location ?? null,
      ghanaCardNumber: null,
      dateOfBirth: null,
      profileVerified: false,
      hasChangedDefaultPassword: false,
      password: extra?.password ?? null,
      maxResaleMarkupPercent: null,
      resaleRuleAcknowledged: false,
      accessType: null,
      accessDispatchedAt: null,
      allowAdminAccess: true,
      allowWalletTopUp: false,
      dashboardMode: startingMode(startPerms),
      defaultPackageName: null,
    };

    setAgents((current) => [...current, newAgent]);
    if (extra?.idFrontImage || extra?.idBackImage || extra?.faceCaptureImage) {
      setApplicationFiles((current) => ({
        ...current,
        [newAgent.id]: { idFront: extra.idFrontImage, idBack: extra.idBackImage, face: extra.faceCaptureImage },
      }));
    }
    submitApprovalRequest(
      "New Agent",
      newAgent.id,
      newAgent.name,
      `New agent "${name}" (${role}) awaiting approval before activation.`,
    );
    sendAgentMessage(newAgent, "Applied");
    // A portal applicant is congratulated and given their sign-in details.
    if (extra?.appliedViaPortal) queueAgentEmail(newAgent, "Applied", extra.password ?? null);
    showToast(`Agent "${name}" added — pending approval.`);
    logActivity("Agent", `Added agent "${name}" (${role}).`);
    return newAgent;
  }

  // You adding an agent yourself: no application to approve — they're active
  // straight away with a temporary password you hand to them.
  function createAgentByAdmin(
    input: NewAgentInput,
  ): { ok: true; agent: AgentProfile; password: string } | { ok: false; errors: NewAgentErrors } {
    const errors = validateNewAgent(input, agents, maxAgentCommissionPercent);
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const password = input.password.trim() || generateTemporaryPassword();
    const created = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    const nextCode = nextAgentCode();

    const startPerms = startingPermissions(input.role);
    const newAgent: AgentProfile = {
      id: `agent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      agentCode: nextCode,
      name: input.name.trim(),
      email: input.email.trim(),
      username: normalizeUsername(input.username),
      role: input.role,
      status: "Active",
      isDefault: false,
      createdAt: created,
      routerIp: input.routerIp,
      assignedAdminId: input.assignedAdminId ?? null,
      lastLogin: "Never",
      walletBalance: 0,
      pendingCommission: 0,
      earnedCommission: 0,
      commissionRatePercent: Number(input.commissionPercent),
      limits: {
        dailySalesLimit: 500,
        dailyVoucherLimit: 100,
        maxDevices: 2,
        maxConcurrentSessions: 10,
        creditLimit: 0,
        refundLimit: 20,
      },
      devices: [],
      permissions: startPerms,
      riskFlag: false,
      requiresWalletFunding: true,
      appliedViaPortal: false,
      phone: input.phone.trim(),
      idFrontFileName: null,
      idBackFileName: null,
      faceCaptureFileName: null,
      whatsapp: input.whatsapp.trim() || null,
      location: input.location.trim() || null,
      ghanaCardNumber: null,
      dateOfBirth: null,
      profileVerified: false,
      hasChangedDefaultPassword: false,
      password,
      maxResaleMarkupPercent: null,
      resaleRuleAcknowledged: false,
      accessType: null,
      accessDispatchedAt: null,
      allowAdminAccess: true,
      allowWalletTopUp: false,
      dashboardMode: startingMode(startPerms),
      defaultPackageName: null,
    };

    setAgents((current) => [...current, newAgent]);
    sendAgentMessage(newAgent, "Approved");
    queueAgentEmail(newAgent, "Approved", password);
    showToast(`Agent "${newAgent.name}" added.`);
    logActivity("Agent", `Added agent "${newAgent.name}" (${newAgent.role}).`);
    return { ok: true, agent: newAgent, password };
  }

  function deleteAgent(id: string) {
    const agent = findAgent(id);

    if (agent?.isDefault) {
      showToast("The default owner profile cannot be deleted.");
      return;
    }

    setAgents((current) => current.filter((a) => a.id !== id));
    setApplicationFiles((current) => {
      if (!(id in current)) return current;
      const { [id]: _removed, ...rest } = current;
      void _removed;
      return rest;
    });

    if (currentAgentId === id) {
      setCurrentAgentId(DEFAULT_AGENT_ID);
    }

    showToast("Agent removed.");
    logActivity("Agent", `Removed agent "${agent?.name ?? id}".`);
  }

  // Same as switching profile, but silent — used by an agent's own
  // dashboard to make everything in that tab act as that agent (created
  // by, wallet, permissions) without a "switched profile" toast, and to put
  // things back when the tab leaves the portal.
  function actAsAgent(id: string) {
    setCurrentAgentId(id);
  }

  function switchCurrentAgent(id: string) {
    if (findAgent(id)) {
      setCurrentAgentId(id);
      showToast(`Switched to ${findAgent(id)?.name}'s profile.`);
    }
  }

  function updateMessageTemplate(trigger: AgentMessageTrigger, message: string) {
    setMessageTemplates((current) => ({ ...current, [trigger]: message }));
    showToast(`"${trigger}" message template updated.`);
    logActivity("Settings", `Updated the "${trigger}" agent message template.`);
  }

  /** Text the agent (approved / suspended). Activity says what really happened, sent or not. */
  function sendAgentMessage(agent: AgentProfile, trigger: AgentMessageTrigger) {
    const message = messageTemplates[trigger].replace(/\{name\}/g, agent.name);
    // A moment first, so an agent added just now is saved on the server.
    window.setTimeout(async () => {
      let problem = "";
      try {
        const res = await fetch("/api/reports/agent-summary", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ agentId: agent.id, message, channel: "sms" }),
        });
        const data = (await res.json().catch(() => ({}))) as { message?: string; summaries?: { status: string }[] };
        if (!res.ok) problem = data.message ?? "the server refused it";
        else if (!data.summaries?.some((row) => row.status === "sent")) problem = "the SMS service did not accept it";
      } catch {
        problem = "no connection";
      }
      logActivity("Agent", problem ? `The "${trigger}" text to ${agent.name} was not sent: ${problem}` : `Sent the "${trigger}" text to ${agent.name}: "${message}"`);
    }, 2000);
  }

  function setAgentStatus(id: string, status: AgentStatus) {
    setAgents((current) =>
      current.map((agent) => (agent.id === id ? { ...agent, status } : agent)),
    );
    const agent = findAgent(id);
    showToast(`${agent?.name ?? "Agent"} marked as ${status}.`);
    logActivity("Agent", `Marked agent "${agent?.name ?? id}" as ${status}.`);

    if (agent && status === "Suspended") {
      sendAgentMessage(agent, "Suspended");
    }
    if (agent && status === "Active" && agent.status !== "Active") {
      sendAgentMessage(agent, "Approved");
    }
  }

  function dispatchAgentAccess(
    id: string,
    accessType: "Permanent" | "Temporary",
    allowAdminAccess: boolean,
    untilMs: number | null = null,
  ) {
    const agent = findAgent(id);
    if (!agent) return;

    const dispatchedAt = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    setAgents((current) =>
      current.map((a) =>
        a.id === id
          ? { ...a, status: "Active", accessType, accessDispatchedAt: dispatchedAt, allowAdminAccess, accessUntilMs: accessType === "Temporary" ? untilMs : null }
          : a,
      ),
    );
    showToast(
      `${accessType} access given to ${agent.name}` +
        (accessType === "Temporary" && untilMs ? ` until ${new Date(untilMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.` : ".") +
        (accessType === "Permanent" && !allowAdminAccess
          ? " You will no longer be able to open their dashboard."
          : ""),
    );
    logActivity(
      "Agent",
      `Dispatched ${accessType.toLowerCase()} agent-portal access to "${agent.name}" (admin access ${allowAdminAccess ? "kept" : "revoked"}).`,
    );
    sendAgentMessage(agent, "Approved");
  }

  function isAgentDashboardLockedForAdmin(agent: AgentProfile) {
    return agent.accessType === "Permanent" && !agent.allowAdminAccess;
  }

  function revokeAgentAccess(id: string) {
    const agent = findAgent(id);
    if (!agent) return;

    setAgents((current) =>
      current.map((a) => (a.id === id ? { ...a, status: "Suspended" } : a)),
    );
    showToast(`Agent-portal access revoked for ${agent.name}.`);
    logActivity("Agent", `Revoked agent-portal access for "${agent.name}".`);
    sendAgentMessage(agent, "Suspended");
  }

  function setInstallerSupportAccess(agentId: string, allow: boolean) {
    const agent = findAgent(agentId);
    if (!agent) return;

    setAgents((current) =>
      current.map((a) => (a.id === agentId ? { ...a, allowAdminAccess: allow } : a)),
    );
    showToast(
      allow
        ? "Installer support access turned back on."
        : "Installer support access turned off — they can no longer open your dashboard.",
    );
    logActivity("Agent", `${agent.name} ${allow ? "re-enabled" : "revoked"} installer support access.`);
  }

  /** A new temporary password, made by the server and shown to you once. The old one stops working. */
  async function resetAgentPassword(id: string) {
    const agent = findAgent(id);
    try {
      const res = await fetch("/api/agents/reset-password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: id }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; email?: string; username?: string; temporaryPassword?: string };
      if (!res.ok || !data.temporaryPassword) {
        showToast(data.message ?? "The password was not changed. Try again.");
        return;
      }
      showNewPassword({ name: agent?.name ?? "Agent", login: data.email || data.username || "", password: data.temporaryPassword });
      logActivity("Agent", `Reset password for agent "${agent?.name ?? id}".`);
    } catch {
      showToast("No connection to the server. The password was not changed.");
    }
  }

  // Self-service profile fields — phone, WhatsApp, email, location, and
  // the identity documents (if not submitted at application time) — an
  // agent can update these themselves any time, immediately, no approval
  // needed. Ghana Card number and date of birth are handled separately
  // below, since those are locked once set.
  function updateAgentContactDetails(
    id: string,
    updates: Partial<Pick<AgentProfile, "phone" | "whatsapp" | "email" | "location" | "idFrontFileName" | "idBackFileName" | "faceCaptureFileName">>,
  ) {
    setAgents((current) =>
      current.map((a) => {
        if (a.id !== id) return a;
        const merged = { ...a, ...updates };
        // Auto-flips on the moment every required item is present — the
        // agent doesn't have to separately "submit" anything once the
        // last field is filled in.
        return { ...merged, profileVerified: isAgentProfileComplete(merged) };
      }),
    );
    showToast("Profile updated.");
    logActivity("Agent", `${findAgent(id)?.name ?? id} updated their profile details.`);
  }

  // Ghana Card number and date of birth: settable freely exactly once —
  // the first time, since nothing was there to get wrong. After that,
  // changing either goes through requestAgentDetailChange instead, which
  // needs admin's approval before it actually takes effect.
  function setInitialIdentityDetails(id: string, ghanaCardNumber: string, dateOfBirth: string) {
    const agent = findAgent(id);
    if (!agent) return;
    // Each is set once: one that is already there stays, and the other can still be filled in later.
    const first = {
      ...(!agent.ghanaCardNumber && ghanaCardNumber ? { ghanaCardNumber } : {}),
      ...(!agent.dateOfBirth && dateOfBirth ? { dateOfBirth } : {}),
    };
    const what = [first.ghanaCardNumber && "ID card number", first.dateOfBirth && "date of birth"].filter(Boolean).join(" and ");
    if (!what) return;
    setAgents((current) =>
      current.map((a) => {
        if (a.id !== id) return a;
        const merged = { ...a, ...first };
        return { ...merged, profileVerified: isAgentProfileComplete(merged) };
      }),
    );
    showToast(`Your ${what} ${what.includes(" and ") ? "are" : "is"} saved.`);
    logActivity("Agent", `${agent.name} set their ${what}.`);
  }

  // Ghana Card number and date of birth, once set, can only be changed
  // through here — it raises a "Sensitive Account Change" admin has to
  // approve; the agent's record doesn't change until they do.
  function requestAgentDetailChange(
    id: string,
    field: "ghanaCardNumber" | "dateOfBirth",
    newValue: string,
  ) {
    const agent = findAgent(id);
    if (!agent) return;
    const fieldLabel = field === "ghanaCardNumber" ? "ID card number" : "date of birth";
    submitApprovalRequest(
      "Sensitive Account Change",
      id,
      agent.name,
      `${agent.name} requests changing their ${fieldLabel} from "${agent[field] ?? "—"}" to "${newValue}".`,
      { field, newValue },
    );
    showToast(`Change request sent to admin — your current ${fieldLabel} stays in place until it's approved.`);
  }

  // Self-service password/username change — the agent's way out of the
  // default password admin gave them at approval. No admin step needed.
  function changeAgentCredentials(id: string, updates: { username?: string; password?: string }) {
    setAgents((current) =>
      current.map((a) =>
        a.id === id
          ? {
              ...a,
              ...(updates.username ? { username: updates.username } : {}),
              ...(updates.password ? { password: updates.password } : {}),
              hasChangedDefaultPassword: true,
            }
          : a,
      ),
    );
    showToast("Login details updated. Use them next time you sign in.");
    logActivity("Agent", `${findAgent(id)?.name ?? id} changed their own login password.`);
  }

  /** One more than the highest number in use, so a code is never given twice after an agent is deleted. */
  function nextAgentCode() {
    const top = agents.reduce((n, a) => Math.max(n, Number(/^AGT-(\d+)$/.exec(a.agentCode ?? "")?.[1]) || 0), agents.length);
    return `AGT-${String(top + 1).padStart(4, "0")}`;
  }

  // Ends every sign-in; they can sign in again. (Blocking a phone is done on the device itself.)
  function forceLogoutAgent(id: string) {
    const agent = findAgent(id);
    setAgents((current) =>
      current.map((a) =>
        a.id === id
          ? { ...a, forcedLogoutAt: new Date().toISOString() }
          : a,
      ),
    );
    showToast(`${agent?.name ?? "Agent"} has been logged out of all devices.`);
    logActivity("Agent", `Force-logged-out agent "${agent?.name ?? id}" from all devices.`);
  }

  function updateAgentProfile(id: string, updates: { name?: string; email?: string; phone?: string | null }) {
    setAgents((current) =>
      current.map((agent) => (agent.id === id ? { ...agent, ...updates } : agent)),
    );
    showToast("Profile updated.");
    logActivity("Agent", `Updated profile details for "${updates.name ?? id}".`);
  }

  // The admin editing an agent's details (the agent can't change these
  // themselves from their own portal except what Profile Settings allows).
  function updateAgentAdminDetails(
    id: string,
    updates: { name: string; phone: string; location: string; notes: string; email?: string; username?: string; title?: AgentTitle | null },
  ): boolean {
    const name = updates.name.trim();
    if (!name) {
      showToast("An agent needs a name.");
      return false;
    }
    const email = updates.email?.trim();
    // Email may be left empty for an agent who has a phone number.
    if (email !== undefined && !(email === "" && updates.phone.trim())) {
      const problem = emailProblem(email, agents, id);
      if (problem) {
        showToast(problem);
        return false;
      }
    }
    const username = updates.username !== undefined ? normalizeUsername(updates.username) : undefined;
    if (username !== undefined) {
      const problem = usernameProblem(username, agents, id);
      if (problem) {
        showToast(problem);
        return false;
      }
    }
    setAgents((current) =>
      current.map((agent) =>
        agent.id === id
          ? {
              ...agent,
              name,
              phone: updates.phone.trim() || null,
              location: updates.location.trim() || null,
              notes: updates.notes.trim(),
              ...(email !== undefined ? { email } : {}),
              ...(username !== undefined ? { username } : {}),
              ...(updates.title !== undefined ? { title: updates.title ?? undefined } : {}),
            }
          : agent,
      ),
    );
    showToast(`${name} updated.`);
    logActivity("Agent", `Edited details for agent "${name}".`);
    return true;
  }

  const SETTING_LABELS: Record<keyof AgentSettings, string> = {
    allowCreateVouchers: "Create vouchers",
    allowCustomVoucherCredentials: "Custom voucher credentials",
    allowViewSalesCommission: "View sales & commission",
    allowViewAssignedRouters: "View assigned routers",
    notifyOnVoucherGeneration: "Voucher alerts",
    notifyByEmail: "Alerts by email",
    notifyBySms: "Alerts by SMS",
    notifyEmailOverride: "Alert email",
    notifyPhoneOverride: "Alert phone",
    payoutNotes: "Payout notes",
    salesSummary: "Sales summary",
    summaryDate: "Sales summary date",
    summaryChannel: "Sales summary by",
    summarySms: "SMS number for messages",
    summaryWhatsapp: "WhatsApp number for messages",
    ownPortalRules: "Own portal & reselling rules",
    seeVoucherCodes: "Can see voucher codes",
    resellingEnabled: "Buy vouchers to resell",
    pricingModel: "Pricing model",
    discountPercent: "Agent discount",
    fixedMarkup: "Agent markup per voucher",
    minQty: "Fewest vouchers per purchase",
    maxQty: "Most vouchers per purchase",
    smsSales: "Sell vouchers by SMS",
  };

  // Saves ONE agent's settings (what they may see and do, and how you hear
  // about what they do).
  // The default (admin) agent's sign-in switch. Off by default: until it is
  // turned on, nobody can sign in with the admin agent's login details.
  function setDefaultAgentLogin(id: string, enabled: boolean) {
    const agent = findAgent(id);
    if (!agent?.isDefault) return;
    setAgents((current) => current.map((a) => (a.id === id ? { ...a, portalLoginEnabled: enabled } : a)));
    showToast(enabled ? "Sign-in with the admin agent's login details is ON." : "Sign-in with the admin agent's login details is OFF.");
    logActivity("Agent", `Turned ${enabled ? "on" : "off"} sign-in with the admin agent's login details.`);
  }

  /** The one sign-in switch: undoes a suspension and a switched-off dashboard together. */
  function letAgentIn(id: string) {
    const agent = findAgent(id);
    if (!agent) return;
    if (agent.portalAccessEnabled === false) setAgents((current) => current.map((a) => (a.id === id ? { ...a, portalAccessEnabled: true } : a)));
    if (agent.status !== "Active") setAgentStatus(id, "Active");
    else showToast(`${agent.name} can sign in again.`);
  }

  // "Allow agent dashboard" - lets this one agent open (or not) their own dashboard.
  function setAgentPortalAccess(id: string, enabled: boolean) {
    const agent = findAgent(id);
    if (!agent) return;
    setAgents((current) => current.map((a) => (a.id === id ? { ...a, portalAccessEnabled: enabled } : a)));
    showToast(enabled ? `${agent.name} can now open their dashboard.` : `${agent.name}'s dashboard is switched off.`);
    logActivity("Agent", `${enabled ? "Allowed" : "Blocked"} ${agent.name}'s agent dashboard.`);
  }

  function updateAgentSettings(id: string, next: AgentSettings) {
    const agent = findAgent(id);
    if (!agent) return;
    // Changed for this agent alone: the settings for all agents stop changing them.
    if (!agent.isDefault) markOwnSettings(id);
    const before = settingsOf(agent);
    const cleaned = normalizeAgentSettings({
      ...next,
      notifyEmailOverride: next.notifyEmailOverride.trim(),
      notifyPhoneOverride: next.notifyPhoneOverride.trim(),
      payoutNotes: next.payoutNotes.trim(),
    });
    const changes = (Object.keys(cleaned) as Array<keyof AgentSettings>)
      .filter((key) => cleaned[key] !== before[key])
      .map((key) => {
        const value = cleaned[key];
        const shown = typeof value === "boolean" ? (value ? "on" : "off") : key === "payoutNotes" ? "updated" : value || "(organization default)";
        return `${SETTING_LABELS[key]} → ${shown}`;
      });

    setAgents((current) => current.map((a) => (a.id === id ? { ...a, settings: cleaned } : a)));

    if (changes.length === 0) {
      showToast(`${agent.name}'s settings are already up to date.`);
      return;
    }
    showToast(`${agent.name}'s settings saved.`);
    logActivity("Agent", `Updated settings for agent "${agent.name}": ${changes.join("; ")}.`);
  }

  function updateAgentPermissions(id: string, permissions: AgentPermissions) {
    setAgents((current) =>
      current.map((agent) =>
        agent.id === id
          ? { ...agent, permissions, dashboardMode: startingMode(permissions) }
          : agent,
      ),
    );
    const agent = findAgent(id);
    showToast(`Permissions updated for ${agent?.name ?? "agent"}.`);
    logActivity("Agent", `Updated permissions for agent "${agent?.name ?? id}".`);
  }

  /**
   * Save the permissions every agent gets. Applies straight away to every agent except the owner and the
   * agents given their own permissions; new agents start with them too.
   */
  function saveDefaultPermissions(permissions: AgentPermissions, allowWalletTopUp: boolean) {
    const own = new Set(permissionDefaults?.own ?? []);
    setPermissionDefaults({ permissions, allowWalletTopUp, own: [...own] });
    const count = agents.filter((a) => !a.isDefault && !own.has(a.id)).length;
    setAgents((current) =>
      current.map((a) => (a.isDefault || own.has(a.id) ? a : { ...a, permissions: { ...permissions }, allowWalletTopUp, dashboardMode: startingMode(permissions) })),
    );
    showToast(`Permissions for all agents saved. Applied to ${count} agent${count === 1 ? "" : "s"}.`);
    logActivity("Agent", `Updated the permissions for all agents (${count} following them).`);
  }

  function markOwnSettings(id: string) {
    setSettingsDefaults((d) => ({
      settings: d?.settings ?? { ...DEFAULT_AGENT_SETTINGS },
      prepaid: d?.prepaid ?? true,
      own: [...new Set([...(d?.own ?? []), id])],
    }));
  }

  /** Save the settings every agent follows (their personal alert email/phone and payout notes stay theirs). */
  function saveDefaultAgentSettings(settings: AgentSettings, prepaid: boolean) {
    const own = new Set(settingsDefaults?.own ?? []);
    setSettingsDefaults({ settings, prepaid, own: [...own] });
    const count = agents.filter((a) => !a.isDefault && !own.has(a.id)).length;
    setAgents((current) =>
      current.map((a) => {
        if (a.isDefault || own.has(a.id)) return a;
        const mine = settingsOf(a);
        const next: AgentSettings = { ...settings };
        PERSONAL_SETTINGS.forEach((k) => (next[k] = mine[k]));
        return { ...a, settings: next, requiresWalletFunding: prepaid };
      }),
    );
    showToast(`Settings for all agents saved. Applied to ${count} agent${count === 1 ? "" : "s"}.`);
    logActivity("Agent", `Updated the settings for all agents (${count} following them).`);
  }

  /** Give one agent their own settings. */
  function setOwnAgentSettings(id: string, settings: AgentSettings, prepaid: boolean) {
    const agent = findAgent(id);
    if (!agent || agent.isDefault) return;
    setAgents((current) => current.map((a) => (a.id === id ? { ...a, settings: normalizeAgentSettings(settings), requiresWalletFunding: prepaid } : a)));
    markOwnSettings(id);
    showToast(`${agent.name}'s own settings saved.`);
    logActivity("Agent", `Gave agent "${agent.name}" their own settings.`);
  }

  /** Put an agent back on the settings for all agents. */
  function followDefaultAgentSettings(id: string) {
    const agent = findAgent(id);
    if (!agent) return;
    setSettingsDefaults((d) => (d ? { ...d, own: d.own.filter((x) => x !== id) } : d));
    if (settingsDefaults) {
      const mine = settingsOf(agent);
      const next: AgentSettings = { ...settingsDefaults.settings };
      PERSONAL_SETTINGS.forEach((k) => (next[k] = mine[k]));
      const prepaid = settingsDefaults.prepaid;
      setAgents((current) => current.map((a) => (a.id === id ? { ...a, settings: next, requiresWalletFunding: prepaid } : a)));
    }
    showToast(`${agent.name} follows the settings for all agents again.`);
    logActivity("Agent", `Put agent "${agent.name}" back on the settings for all agents.`);
  }

  /** Give one agent their own permissions; the all-agents permissions stop changing them. */
  function setOwnAgentPermissions(id: string, permissions: AgentPermissions, allowWalletTopUp: boolean) {
    const agent = findAgent(id);
    if (!agent || agent.isDefault) return;
    setAgents((current) => current.map((a) => (a.id === id ? { ...a, permissions: { ...permissions }, allowWalletTopUp, dashboardMode: startingMode(permissions) } : a)));
    setPermissionDefaults((d) => ({
      permissions: d?.permissions ?? { ...READY_TO_WORK_PERMISSIONS },
      allowWalletTopUp: d?.allowWalletTopUp ?? false,
      own: [...new Set([...(d?.own ?? []), id])],
    }));
    showToast(`${agent.name} now has their own permissions.`);
    logActivity("Agent", `Gave agent "${agent.name}" their own permissions.`);
  }

  /** Agent page -> Permissions: change what one agent may do. Only what is given changes. */
  function setAgentRights(
    id: string,
    change: { permissions?: AgentPermissions; settings?: Partial<AgentSettings>; requiresWalletFunding?: boolean; allowWalletTopUp?: boolean; allowedPackageNames?: string[] },
  ) {
    const agent = findAgent(id);
    if (!agent || agent.isDefault) return;
    const { permissions, settings, allowedPackageNames, ...rest } = change;
    setAgents((current) => current.map((a) => (a.id === id ? {
      ...a,
      ...rest,
      ...(permissions ? { permissions: { ...permissions }, dashboardMode: startingMode(permissions), allowedPackageNames: creatorPackageNames(a) } : {}),
      ...(settings ? { settings: { ...settingsOf(a), ...settings } } : {}),
      ...(allowedPackageNames ? { allowedPackageNames, defaultPackageName: allowedPackageNames[0] ?? null } : {}),
    } : a)));
    // Changed for this agent alone: the rules for all agents stop changing them.
    if (settings || change.requiresWalletFunding !== undefined) markOwnSettings(id);
    if (permissions || change.allowWalletTopUp !== undefined) {
      setPermissionDefaults((d) => ({
        permissions: d?.permissions ?? { ...READY_TO_WORK_PERMISSIONS },
        allowWalletTopUp: d?.allowWalletTopUp ?? false,
        own: [...new Set([...(d?.own ?? []), id])],
      }));
    }
    showToast(`${agent.name}'s permissions saved.`);
    const what = [
      permissions && "permissions",
      ...Object.keys(settings ?? {}).map((k) => SETTING_LABELS[k as keyof AgentSettings].toLowerCase()),
      change.requiresWalletFunding !== undefined && "how they pay for vouchers",
      change.allowWalletTopUp !== undefined && "wallet top-up",
      allowedPackageNames && "their packages",
    ].filter(Boolean);
    logActivity("Agent", `Changed what agent "${agent.name}" may do: ${what.join(", ")}.`);
  }

  /** Put an agent back on the all-agents permissions. */
  function followDefaultPermissions(id: string) {
    const agent = findAgent(id);
    if (!agent) return;
    setPermissionDefaults((d) => (d ? { ...d, own: d.own.filter((x) => x !== id) } : d));
    if (permissionDefaults) {
      const { permissions, allowWalletTopUp } = permissionDefaults;
      setAgents((current) => current.map((a) => (a.id === id ? { ...a, permissions: { ...permissions }, allowWalletTopUp, dashboardMode: startingMode(permissions) } : a)));
    }
    showToast(`${agent.name} follows the permissions for all agents again.`);
    logActivity("Agent", `Put agent "${agent.name}" back on the permissions for all agents.`);
  }

  /**
   * Copy one agent's saved permissions (with how they get vouchers and wallet top-up) or settings to other agents. Personal settings (their own alert email/phone, your payout notes) are kept.
   * The account owner's own profile is never changed.
   */
  /** Copy one agent's permissions and/or settings to other agents, once. Later changes to either stay apart. */
  function copyAgentSetup(fromId: string, toIds: string[], what: "permissions" | "settings" | "both") {
    const from = findAgent(fromId);
    if (!from) return;
    copySetupTo(toIds.filter((id) => id !== fromId), what, {
      permissions: { ...from.permissions },
      dashboardMode: from.dashboardMode,
      defaultPackageName: from.defaultPackageName,
      allowedPackageNames: from.allowedPackageNames ?? null,
      allowWalletTopUp: from.allowWalletTopUp,
      requiresWalletFunding: from.requiresWalletFunding,
      settings: settingsOf(from),
    }, `${from.name}'s`);
  }

  /** Give chosen agents the default setup ("Ready to work" and the normal settings), once. */
  function applyDefaultAgentSetup(toIds: string[], what: "permissions" | "settings" | "both") {
    copySetupTo(toIds, what, {
      permissions: { ...READY_TO_WORK_PERMISSIONS },
      dashboardMode: "standard",
      defaultPackageName: null,
      allowedPackageNames: null,
      allowWalletTopUp: false,
      requiresWalletFunding: true,
      settings: { ...DEFAULT_AGENT_SETTINGS },
    }, "the default");
  }

  const pickRights = (s: AgentSettings) => ({
    allowCreateVouchers: s.allowCreateVouchers,
    allowCustomVoucherCredentials: s.allowCustomVoucherCredentials,
    allowViewSalesCommission: s.allowViewSalesCommission,
    allowViewAssignedRouters: s.allowViewAssignedRouters,
  });

  function copySetupTo(
    toIds: string[],
    what: "permissions" | "settings" | "both",
    src: Pick<AgentProfile, "permissions" | "dashboardMode" | "defaultPackageName" | "allowedPackageNames" | "allowWalletTopUp" | "requiresWalletFunding"> & { settings: AgentSettings },
    fromLabel: string,
  ) {
    const targets = new Set(toIds.filter((id) => !findAgent(id)?.isDefault));
    if (targets.size === 0) return showToast("Choose at least one agent.");
    const names = agents.filter((a) => targets.has(a.id)).map((a) => a.name);
    const perms = what !== "settings";
    const sets = what !== "permissions";
    setAgents((current) =>
      current.map((a) => {
        if (!targets.has(a.id)) return a;
        let next = a;
        if (perms) {
          next = {
            ...next,
            permissions: { ...src.permissions },
            dashboardMode: src.dashboardMode,
            defaultPackageName: src.defaultPackageName,
            allowedPackageNames: src.allowedPackageNames ?? null,
            allowWalletTopUp: src.allowWalletTopUp,
            requiresWalletFunding: src.requiresWalletFunding,
            settings: { ...settingsOf(next), ...pickRights(src.settings) },
          };
        }
        if (sets) {
          const own = settingsOf(a);
          next = {
            ...next,
            settings: {
              ...src.settings,
              // On the Permissions tab, so copied with the permissions.
              ...pickRights(settingsOf(next)),
              // Personal to each agent: kept as they are.
              notifyEmailOverride: own.notifyEmailOverride,
              notifyPhoneOverride: own.notifyPhoneOverride,
              payoutNotes: own.payoutNotes,
              summarySms: own.summarySms,
              summaryWhatsapp: own.summaryWhatsapp,
            },
          };
        }
        return next;
      }),
    );
    const label = what === "both" ? "Settings and permissions" : what === "permissions" ? "Permissions" : "Settings";
    showToast(`${label} from ${fromLabel} applied to ${targets.size} agent${targets.size === 1 ? "" : "s"}.`);
    logActivity("Agent", `Applied ${fromLabel} ${what === "both" ? "settings and permissions" : what} to ${names.join(", ")}.`);
  }

  function updateAgentLimits(id: string, limits: AgentLimits) {
    setAgents((current) =>
      current.map((agent) => (agent.id === id ? { ...agent, limits } : agent)),
    );
    const agent = findAgent(id);
    showToast(`Limits updated for ${agent?.name ?? "agent"}.`);
    logActivity("Agent", `Updated limits for agent "${agent?.name ?? id}".`);
  }

  function updateAgentRouter(id: string, routerIp: string) {
    setAgents((current) =>
      current.map((agent) => (agent.id === id ? { ...agent, routerIp } : agent)),
    );
    const agent = findAgent(id);
    const router = routers.find((r) => r.ip === routerIp);
    showToast(`${agent?.name ?? "Agent"} assigned to ${router?.name ?? "router"}.`);
    logActivity("Agent", `Assigned agent "${agent?.name ?? id}" to router "${router?.name ?? routerIp}".`);
  }

  function updateAgentExtraRouters(id: string, routerIps: string[]) {
    const agent = findAgent(id);
    const extra = [...new Set(routerIps)].filter((ip) => ip && ip !== agent?.routerIp);
    setAgents((current) => current.map((a) => (a.id === id ? { ...a, routerIps: extra } : a)));
    logActivity("Agent", `Agent "${agent?.name ?? id}" can now also use ${extra.length} other router${extra.length === 1 ? "" : "s"}.`);
  }

  /** True once the server has changed the wallet; otherwise the reason is shown and nothing is recorded. */
  async function adjustAgentWallet(id: string, amount: number, note: string, meta?: { method?: string; reference?: string; requestId?: string }): Promise<boolean> {
    const agent = findAgent(id);
    // A genuine deposit (positive amount) gets topped up with the
    // agent's commission rate as bonus value on top of what was actually
    // paid in — e.g. a 15% rate on a GH₵20 deposit credits GH₵23, so the
    // extra voucher value IS their commission, taken automatically at the
    // moment they fund their wallet rather than tracked separately.
    // Debits (topping down, corrections) always apply exactly as given.
    // Needs the wallet.commissionBonus permission; without it, or with no
    // rate set, a deposit credits at face value like it always did.
    const hasBonusPermission = agent?.permissions["wallet.commissionBonus"] === "Allowed";
    const rate = agent?.commissionRatePercent ?? 0;
    const bonusApplies = amount > 0 && hasBonusPermission && rate > 0;
    const bonusAmount = bonusApplies ? Math.round(amount * (rate / 100) * 100) / 100 : 0;
    const creditedAmount = amount + bonusAmount;

    // The server adds it to the balance stored now (a save of the agent list never changes a wallet).
    try {
      const res = await fetch("/api/agents/wallet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId: id, amount: creditedAmount, note, requestId: meta?.requestId }),
      });
      const data = (await res.json().catch(() => ({}))) as { walletBalance?: number; message?: string };
      if (!res.ok || typeof data.walletBalance !== "number") {
        showToast(data.message ?? "The wallet was not changed. Try again.");
        return false;
      }
      setAgents((current) => current.map((a) => (a.id === id ? { ...a, walletBalance: data.walletBalance! } : a)));
    } catch {
      showToast("The wallet was not changed. Check your connection and try again.");
      return false;
    }
    // Money the agent paid in up front: kept in the payment history (Payment → Agent payments).
    if (amount > 0) {
      const entry: AgentPayment = {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        agentId: id,
        kind: "topup",
        amount: Math.round(amount * 100) / 100,
        method: meta?.method ?? "Wallet credit",
        reference: meta?.reference ?? "",
        note,
        atMs: Date.now(),
        recordedBy: "Admin",
      };
      setAgentPayments((current) => [entry, ...current]);
    }

    if (bonusApplies) {
      showToast(
        `Credited ${sym()} ${amount.toFixed(2)} + ${sym()} ${bonusAmount.toFixed(2)} commission bonus (${rate}%) = ${sym()} ${creditedAmount.toFixed(2)} to ${agent?.name ?? "agent"}'s wallet.`,
      );
      logActivity(
        "Agent",
        `Wallet top-up of ${sym()} ${amount.toFixed(2)} for agent "${agent?.name ?? id}" — ${note}. Commission bonus ${sym()} ${bonusAmount.toFixed(2)} (${rate}%) applied, ${sym()} ${creditedAmount.toFixed(2)} credited.`,
      );
    } else {
      showToast(
        `${amount >= 0 ? "Credited" : "Debited"} ${sym()} ${Math.abs(amount).toFixed(2)} ${
          amount >= 0 ? "to" : "from"
        } ${agent?.name ?? "agent"}'s wallet.`,
      );
      logActivity(
        "Agent",
        `Wallet adjustment of ${sym()} ${amount.toFixed(2)} for agent "${agent?.name ?? id}" — ${note}.`,
      );
    }
    return true;
  }

  // The minimal permission set for "Voucher Creator" — can see their own
  // dashboard and sell/print vouchers, nothing else. Which package they
  // can sell is locked separately via defaultPackageName.
  function buildVoucherCreatorPermissions() {
    const result: Record<string, "Allowed" | "Denied" | "Approval Required"> = {};
    for (const key of Object.keys(PERMISSION_PRESETS["Read Only"])) {
      result[key] = "Denied";
    }
    ["dashboard.view", "dashboard.viewOwnKpis", "voucher.view", "voucher.generate", "voucher.sell", "voucher.print", ...SELF_SERVICE_PERMISSIONS].forEach(
      (key) => {
        result[key] = "Allowed";
      },
    );
    BASE_AGENT_PERMISSIONS.forEach((key) => {
      result[key] = "Allowed";
    });
    return result;
  }

  function applyAgentDashboardMode(
    agentId: string,
    mode: AgentProfile["dashboardMode"],
    defaultPackageName?: string | null,
    allowedPackageNames?: string[] | null,
  ) {
    setAgents((current) =>
      current.map((agent) => {
        if (agent.id !== agentId) return agent;
        if (mode === "standard") {
          return { ...agent, dashboardMode: mode, allowedPackageNames: creatorPackageNames(agent), permissions: { ...READY_TO_WORK_PERMISSIONS } };
        }
        if (mode === "viewOnly") {
          return {
            ...agent,
            dashboardMode: mode,
            allowedPackageNames: creatorPackageNames(agent),
            permissions: { ...PERMISSION_PRESETS["Read Only"] },
          };
        }
        if (mode === "voucherCreator") {
          return {
            ...agent,
            dashboardMode: mode,
            defaultPackageName: allowedPackageNames !== undefined ? (allowedPackageNames?.[0] ?? null) : (defaultPackageName ?? agent.defaultPackageName ?? null),
            allowedPackageNames: allowedPackageNames !== undefined ? allowedPackageNames : agent.allowedPackageNames ?? null,
            permissions: buildVoucherCreatorPermissions(),
          };
        }
        // "custom": hand over to whatever the admin sets in the granular
        // permissions editor. If they're moving off a stricter tier, start
        // them from a sensible fuller baseline instead of leaving them
        // stuck on Read Only / voucher-only permissions.
        // Leaving "Ready to work" keeps its permissions so you can switch single ones off.
        const wasRestricted = agent.dashboardMode === "viewOnly" || agent.dashboardMode === "voucherCreator";
        return {
          ...agent,
          dashboardMode: mode,
          defaultPackageName: null,
          permissions: wasRestricted ? { ...PERMISSION_PRESETS["Associate Admin"] } : agent.permissions,
        };
      }),
    );
    const agent = findAgent(agentId);
    const modeLabel = mode === "standard" ? "Ready to work" : mode === "viewOnly" ? "Viewer only" : mode === "voucherCreator" ? "Vouchers only" : "Custom";
    showToast(`${agent?.name ?? "Agent"} is now "${modeLabel}".`);
    logActivity("Agent", `Set dashboard mode for "${agent?.name ?? agentId}" to ${modeLabel}.`);
  }

  function toggleAgentWalletTopUp(agentId: string) {
    setAgents((current) =>
      current.map((agent) =>
        agent.id === agentId ? { ...agent, allowWalletTopUp: !agent.allowWalletTopUp } : agent,
      ),
    );
    const agent = findAgent(agentId);
    showToast(
      `Wallet top-up ${agent?.allowWalletTopUp ? "disabled" : "enabled"} for ${agent?.name ?? "agent"}.`,
    );
    logActivity(
      "Agent",
      `${agent?.allowWalletTopUp ? "Disabled" : "Enabled"} self wallet top-up for "${agent?.name ?? agentId}".`,
    );
  }

  function setAgentDeviceStatus(
    agentId: string,
    deviceId: string,
    status: AgentDevice["status"],
  ) {
    setAgents((current) =>
      current.map((agent) =>
        agent.id === agentId
          ? {
              ...agent,
              devices: agent.devices.map((device) =>
                device.id === deviceId ? { ...device, status } : device,
              ),
            }
          : agent,
      ),
    );
    showToast(`Device ${status === "Blocked" ? "blocked" : "unblocked"}.`);
    logActivity("Agent", `${status === "Blocked" ? "Blocked" : "Unblocked"} a device for agent ${agentId}.`);
  }

  function submitApprovalRequest(
    type: ApprovalType,
    agentId: string,
    agentName: string,
    summary: string,
    payload?: ApprovalRequest["payload"],
  ) {
    const newRequest: ApprovalRequest = {
      id: `appr-${Date.now()}`,
      type,
      agentId,
      agentName,
      summary,
      status: "Pending",
      createdAt: new Date().toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      decidedAt: null,
      decidedBy: null,
      reason: null,
      payload,
    };
    setApprovalRequests((current) => [newRequest, ...current]);
    logActivity("Agent", `New approval request: ${type} for ${agentName}.`);
    return newRequest;
  }

  const deciding = useRef(new Set<string>());
  async function decideApproval(
    id: string,
    decision: "Approved" | "Rejected",
    reason: string,
  ) {
    const request = approvalRequests.find((r) => r.id === id);
    if (!request || (request.status !== "Pending" && request.status !== "Under Review") || deciding.current.has(id)) return;
    // Money first: the request is only marked approved once the wallet really has it.
    const topUp = request.type === "Credit Request" && decision === "Approved" && request.payload && "kind" in request.payload && request.payload.kind === "walletTopUp" ? request.payload : null;
    if (topUp) {
      deciding.current.add(id);
      const { amount, method, phone } = topUp;
      const credited = await adjustAgentWallet(request.agentId, amount, `Top-up via ${method}${phone ? ` (${phone})` : ""}, approved`, { method, reference: phone, requestId: id });
      deciding.current.delete(id);
      if (!credited) return;
    }

    const decidedByName = findAgent(currentAgentId)?.name ?? "Admin";
    const decidedAt = new Date().toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    setApprovalRequests((current) =>
      current.map((r) =>
        r.id === id
          ? { ...r, status: decision, decidedAt, decidedBy: decidedByName, reason }
          : r,
      ),
    );

    if (request.type === "New Agent" && decision === "Approved") {
      setAgentStatus(request.agentId, "Active");
      // People who applied themselves start with no permissions: give them "Ready to work"
      // (or the all-agents permissions) so they can start straight away.
      const applicant = findAgent(request.agentId);
      if (applicant && Object.keys(applicant.permissions ?? {}).length === 0) {
        const startPerms = startingPermissions(applicant.role);
        setAgents((current) =>
          current.map((a) => (a.id === request.agentId ? { ...a, permissions: startPerms, dashboardMode: startingMode(startPerms) } : a)),
        );
      }
      const approved = findAgent(request.agentId);
      // Stored passwords come back hidden; the agent chose it themselves when applying.
      if (approved) queueAgentEmail(approved, "Approved", approved.password && !approved.password.startsWith("••") ? approved.password : null);
    } else if (request.type === "New Agent" && decision === "Rejected") {
      setAgentStatus(request.agentId, "Deactivated");
    }

    if (request.type === "Sensitive Account Change" && decision === "Approved" && request.payload && "field" in request.payload) {
      const { field, newValue } = request.payload;
      setAgents((current) =>
        current.map((a) => (a.id === request.agentId ? { ...a, [field]: newValue } : a)),
      );
    }

    showToast(`Request ${decision.toLowerCase()}.`);
    logActivity(
      "Agent",
      `${decision} approval request "${request.type}" for ${request.agentName}.`,
    );
  }

  function updateCommissionSettings(updates: Partial<CommissionSettings>) {
    setCommissionSettings((current) => ({ ...current, ...updates }));
    showToast("Commission settings saved.");
    logActivity("Settings", "Updated agent commission settings.");
  }

  return {
    agents,
    setAgents,
    approvalRequests,
    currentAgentId,
    messageTemplates,
    commissionSettings,
    maxAgentCommissionPercent,
    updateMaxAgentCommissionPercent,
    setAgentCommissionRate,
    setAgentMaxResaleMarkup,
    acknowledgeResaleRule,
    updateCommissionSettings,
    toggleWalletFundingRequirement,
    getMaxAffordableVouchers,
    findAgent,
    addAgent,
    deleteAgent,
    switchCurrentAgent,
    actAsAgent,
    updateMessageTemplate,
    sendAgentMessage,
    setAgentStatus,
    dispatchAgentAccess,
    isAgentDashboardLockedForAdmin,
    revokeAgentAccess,
    setInstallerSupportAccess,
    resetAgentPassword,
    updateAgentContactDetails,
    setInitialIdentityDetails,
    requestAgentDetailChange,
    changeAgentCredentials,
    forceLogoutAgent,
    updateAgentProfile,
    updateAgentAdminDetails,
    updateAgentSettings,
    setDefaultAgentLogin,
    setAgentPortalAccess,
    createAgentByAdmin,
    applicationFiles,
    notifiedApplicationIds,
    markApplicationsNotified,
    agentEmails,
    markAgentEmailOpened,
    removeSampleApplications,
    updateAgentPermissions,
    copyAgentSetup,
    applyDefaultAgentSetup,
    permissionDefaults,
    saveDefaultPermissions,
    setOwnAgentPermissions, setAgentRights, letAgentIn,
    followDefaultPermissions,
    settingsDefaults,
    saveDefaultAgentSettings,
    setOwnAgentSettings,
    followDefaultAgentSettings,
    updateAgentLimits,
    updateAgentRouter,
    updateAgentExtraRouters,
    adjustAgentWallet,
    agentPayments,
    recordAgentPayout,
    applyAgentDashboardMode,
    toggleAgentWalletTopUp,
    setAgentDeviceStatus,
    inviteManagerToSite,
    submitApprovalRequest,
    decideApproval,
  };
}
