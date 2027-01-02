// Who may see / change which saved slice.
//
// Admin: everything. Agents and installers: not the admin-only settings, and
// never other people's passwords (hidden on read, and kept as-is on write so
// an agent's screen saving the agent list can't change anyone's password).

import { dropUnpaidVouchers } from "./accessGate";
import { hashPassword, type Session } from "./auth";
import { findPackageByName, priceOf } from "./packages";
import { addAudit, currentTenantId, getState, getTenant, setState, tenantData } from "./store";
import { onDefaultLogin } from "./defaultLogin";
import { moneyKeyLocked } from "./moneyCode";
import { clientKeyLocked, defaultLoginLocked, installerKeyHidden, installerKeyLocked, isHandedOverClient } from "./installerAccess";
import { loyaltyKey } from "./loyalty";
import { keepSignIns } from "./agentSignIns";
import { agentScope, filterByScope, filterForStaff, mergeByScope, mergeForStaff, staffCanRead, staffCanWrite, giveNewRoutersTo, staffConfigures, staffOf, staffRoleOf } from "./staff";

type Policy = { voucherMaxQuantity?: number; agentResellingEnabled?: boolean; agentPricingModel?: string; agentDiscountPercent?: number; agentFixedMarkup?: number };

/** The rules for one agent: their own Portal & reselling (agent page -> Settings) when switched on, else the business's. */
export function policyForAgent<T extends Record<string, unknown>>(agent: Record<string, unknown> | null | undefined, policy: T): T & Policy & { smsVoucherSalesEnabled?: boolean } {
  const own = (agent?.settings ?? null) as Record<string, unknown> | null;
  if (!own || own.ownPortalRules !== true) return policy;
  return {
    ...policy,
    agentResellingEnabled: own.resellingEnabled !== false,
    agentPricingModel: typeof own.pricingModel === "string" && own.pricingModel ? own.pricingModel : (policy as Policy).agentPricingModel,
    agentDiscountPercent: Number.isFinite(Number(own.discountPercent)) ? Number(own.discountPercent) : (policy as Policy).agentDiscountPercent,
    agentFixedMarkup: Number.isFinite(Number(own.fixedMarkup)) ? Number(own.fixedMarkup) : (policy as Policy).agentFixedMarkup,
    smsVoucherSalesEnabled: own.smsSales === true,
    ...(Number(own.maxQty) > 0 ? { voucherMaxQuantity: Number(own.maxQty) } : {}),
  };
}

/** What a reselling agent pays per voucher (same rules as the dashboard's Pricing model). */
function agentPrice(packageName: string, policy: Policy): number {
  const pkg = findPackageByName(packageName) as ({ price: string; agentPrice?: string } & Record<string, unknown>) | null;
  if (!pkg) return 0;
  const retail = priceOf(pkg as never);
  if (retail <= 0 || !policy.agentResellingEnabled) return Math.max(0, retail);
  const model = policy.agentPricingModel ?? "";
  let price = retail;
  if (model.startsWith("Percentage")) price = retail * (1 - Math.max(0, Math.min(100, Number(policy.agentDiscountPercent ?? 10) || 0)) / 100);
  else if (model.startsWith("Fixed")) price = retail - Math.max(0, Number(policy.agentFixedMarkup ?? 1) || 0);
  else {
    const own = Number(String(pkg.agentPrice ?? "").replace(/[^0-9.]/g, ""));
    if (own > 0) price = own;
  }
  return Math.round(Math.max(0, Math.min(retail, price)) * 100) / 100;
}

/**
 * Vouchers an agent creates are paid for here, on the server: each new voucher in an agent's save is
 * put on that agent and, when the agent works from a wallet, its agent price is taken from the wallet.
 * Vouchers the wallet cannot cover are not kept. The browser cannot add free vouchers any more.
 */
function chargeAgentForNewVouchers(session: Session, incoming: Row[], stored: unknown): Row[] {
  const oldCodes = new Set((Array.isArray(stored) ? (stored as Row[]) : []).map((v) => String(v?.code ?? "").toLowerCase()));
  const isNew = (v: Row) => v && !oldCodes.has(String(v.code ?? "").toLowerCase());
  if (!incoming.some(isNew)) return incoming;
  const agents = getState("agents")?.value;
  const list = Array.isArray(agents) ? (agents as Row[]) : [];
  const agent = list.find((a) => a?.id === session.sub);
  const policy = policyForAgent(agent, (getState("hotspotPolicySettings")?.value ?? {}) as Policy);
  // What the agent may make at all (Agent page -> Permissions), checked here and not only on screen.
  const perms = (agent?.permissions ?? {}) as Record<string, string>;
  const getsOnly = (agent?.settings as { allowCreateVouchers?: boolean } | undefined)?.allowCreateVouchers === false;
  const mayMake = !!agent && agent.status === "Active" && (agent.isDefault === true || (!getsOnly && (perms["voucher.generate"] === "Allowed" || perms["voucher.sell"] === "Allowed")));
  const allowed = agent?.isDefault !== true && Array.isArray(agent?.allowedPackageNames) && (agent!.allowedPackageNames as unknown[]).length > 0 ? new Set((agent!.allowedPackageNames as unknown[]).map(String)) : null;
  const max = Number(policy.voucherMaxQuantity) > 0 ? Number(policy.voucherMaxQuantity) : 0;
  const perBatch = new Map<string, number>();
  let blocked = 0;
  // Agents -> Limits: how many vouchers, and worth how much, they may make in 24 hours (0 = no limit).
  const limits = (agent?.limits ?? {}) as { active?: boolean; dailyVoucherLimit?: number; dailySalesLimit?: number };
  const dayVouchers = agent?.isDefault !== true && limits.active === true && Number(limits.dailyVoucherLimit) > 0 ? Number(limits.dailyVoucherLimit) : 0;
  const daySales = agent?.isDefault !== true && limits.active === true && Number(limits.dailySalesLimit) > 0 ? Number(limits.dailySalesLimit) : 0;
  const recentOwn = dayVouchers || daySales
    ? (Array.isArray(stored) ? (stored as Row[]) : []).filter((v) => v?.agentId === session.sub && Number(v.generatedAtMs) > Date.now() - 86_400_000)
    : [];
  let madeToday = recentOwn.length;
  let valueToday = daySales
    ? recentOwn.reduce((sum, v) => {
        const p = v.saleType === "Giveaway" ? null : findPackageByName(String(v.packageName ?? ""));
        return sum + (p ? priceOf(p) : 0);
      }, 0)
    : 0;
  incoming = incoming.filter((v) => {
    if (!isNew(v)) return true;
    const name = String(v.packageName ?? "");
    const pkg = findPackageByName(name) as Row | null;
    const batch = String(v.batchId ?? "");
    const n = (perBatch.get(batch) ?? 0) + 1;
    perBatch.set(batch, n);
    const price = v.saleType === "Giveaway" ? 0 : pkg ? priceOf(pkg as never) : 0;
    const inLimits = (!dayVouchers || madeToday + 1 <= dayVouchers) && (!daySales || valueToday + price <= daySales + 1e-9);
    const ok = inLimits && mayMake && (!allowed || allowed.has(name)) && !!pkg && pkg.pendingApproval !== true && (!max || n <= max);
    if (!ok) blocked += 1;
    else {
      madeToday += 1;
      valueToday += price;
    }
    return ok;
  }).map((v) => {
    if (!isNew(v)) return v;
    // Extra time and data come from the customer actions only, and the date made counts for the daily limit.
    const { extraSeconds: _s, extraBytes: _b, autoRenew: _r, addedTo: _a, changes: _c, ...rest } = v;
    void _c; void _s; void _b; void _r; void _a;
    return (dayVouchers || daySales) && !(Math.abs(Number(rest.generatedAtMs) - Date.now()) < 600_000) ? { ...rest, generatedAtMs: Date.now() } : rest;
  });
  if (blocked > 0) addAudit({ type: "agent-vouchers", text: `${String(agent?.name ?? session.sub)}: ${blocked} voucher(s) not created (not allowed for this agent)`, actor: session.email });
  // The business's own agent account shares its id with the owner: what it makes is marked as made in the portal.
  const mine = (v: Row) => (isNew(v) ? { ...v, agentId: session.sub, ...(agent?.isDefault === true ? { agentSide: true } : {}) } : v);
  if (!agent || agent.isDefault === true || agent.requiresWalletFunding !== true) return incoming.map(mine);
  let wallet = Number(agent.walletBalance) || 0;
  let charged = 0;
  let refused = 0;
  const kept: Row[] = [];
  for (const v of incoming) {
    if (!isNew(v)) {
      kept.push(v);
      continue;
    }
    const price = agentPrice(String(v.packageName ?? ""), policy);
    if (price > wallet + 1e-9) {
      refused += 1;
      continue;
    }
    wallet = Math.round((wallet - price) * 100) / 100;
    charged = Math.round((charged + price) * 100) / 100;
    kept.push({ ...v, agentId: session.sub });
  }
  if (charged > 0 || refused > 0) {
    setState("agents", list.map((a) => (a?.id === session.sub ? { ...a, walletBalance: wallet } : a)), "server");
    addAudit({ type: "agent-wallet", text: `${String(agent.name ?? session.sub)}: ${charged.toFixed(2)} taken for new vouchers${refused ? `, ${refused} not created (wallet too low)` : ""}`, actor: session.email });
  }
  return kept;
}

/**
 * Vouchers the owner makes while acting as a wallet agent (their "Open agent dashboard") are taken
 * from that agent's wallet here, the same as the dashboard shows. The owner's own saves of the agent
 * list never change a wallet, so an old open tab cannot put an earlier balance back.
 */
function chargeWalletAgentsForOwnerVouchers(session: Session, incoming: Row[], stored: unknown): Row[] {
  const oldCodes = new Set((Array.isArray(stored) ? (stored as Row[]) : []).map((v) => String(v?.code ?? "").toLowerCase()));
  const fresh = incoming.filter((v) => v && !oldCodes.has(String(v.code ?? "").toLowerCase()) && v.saleType !== "Giveaway" && v.agentId);
  if (fresh.length === 0) return incoming;
  const list = (Array.isArray(getState("agents")?.value) ? getState("agents")!.value : []) as Row[];
  const base = (getState("hotspotPolicySettings")?.value ?? {}) as Policy;
  const take = new Map<string, number>();
  for (const v of fresh) {
    const agent = list.find((a) => a?.id === v.agentId);
    if (!agent || agent.isDefault || agent.requiresWalletFunding !== true) continue;
    const price = agentPrice(String(v.packageName ?? ""), policyForAgent(agent, base));
    if (price > 0) take.set(String(agent.id), Math.round(((take.get(String(agent.id)) ?? 0) + price) * 100) / 100);
  }
  if (take.size === 0) return incoming;
  setState("agents", list.map((a) => (a && take.has(String(a.id)) ? { ...a, walletBalance: Math.max(0, Math.round(((Number(a.walletBalance) || 0) - take.get(String(a.id))!) * 100) / 100) } : a)), "server");
  for (const [id, amount] of take) addAudit({ type: "agent-wallet", text: `${String(list.find((a) => a?.id === id)?.name ?? id)}: ${amount.toFixed(2)} taken for vouchers made from the owner's dashboard`, actor: session.email });
  return incoming;
}

/** What a stored (hashed) password looks like when read back. Saving it unchanged keeps the stored hash. */
export const HIDDEN_PASSWORD = "••••••••";
const isHashed = (value: unknown) => typeof value === "string" && value.startsWith("scrypt$");

/** Fields only the owner may change on an agent (an agent saving the list cannot give itself these). */
const AGENT_LOCKED = [
  "role", "title", "status", "permissions", "isDefault", "assignedAdminId", "commissionRatePercent", "maxResaleMarkupPercent",
  "requiresWalletFunding", "dashboardMode", "defaultPackageName", "allowedPackageNames", "forcedLogoutAt", "routerIp", "routerIps", "allowAdminAccess", "allowWalletTopUp",
  "limits", "settings", "portalLoginEnabled", "riskFlag", "accessType", "accessUntilMs", "earnedCommission", "pendingCommission",
] as const;
/** Router fields that control the router itself: only the owner changes them. */
const ROUTER_LOCKED = [
  "ip", "liveUsers", "provisioningToken", "loginMode", "routerType", "openPorts", "cudyAps", "pauseLan", "pausedPorts", "disconnected",
  "paused", "hotspotEnabled", "pppoeEnabled", "freeWifiEnabled", "freeWifiUntilMs", "remoteAccessEnabled", "remoteAccessHold",
  "adminFromWan", "wanInterface", "managementPort", "hotspotNetwork", "hotspotGatewayIp", "multiWanMode", "ispLinks",
  "defaultSetup", "siteId", "apiUsername", "apiPassword", "radiusSecret", "adminPasswordSetAt", "adminPasswordDismissed", "routerUsers", "autoBackup", "backupTime",
] as const;
/** Package fields that set what is charged: only the owner changes them. */
const PACKAGE_LOCKED = ["price", "agentPrice", "durationValue", "durationUnit", "fupValue", "fupUnit", "slowAfterMbps", "downloadMbps", "uploadMbps"] as const;

/** How a router is set up. The owner of a business that was set up for them keeps selling, pausing and looking; this stays. */
const PAUSING = new Set<string>(["liveUsers", "pauseLan", "pausedPorts", "disconnected", "paused", "freeWifiEnabled", "freeWifiUntilMs"]);
const CLIENT_ROUTER_LOCKED = ROUTER_LOCKED.filter((f) => !PAUSING.has(f));
/** Their saved router list: no router added or taken away, and none set up differently. */
function clientRouters(incoming: Row[], stored: unknown): Row[] {
  const oldRows = (Array.isArray(stored) ? (stored as Row[]) : []).filter(Boolean);
  const old = new Map(oldRows.map((r) => [r.ip, r])), sent = new Set(incoming.map((r) => r?.ip));
  return [...incoming.filter((r) => r && old.has(r.ip)).map((r) => keepFields(r, old.get(r.ip)!, CLIENT_ROUTER_LOCKED)), ...oldRows.filter((r) => !sent.has(r.ip))];
}

function keepFields(row: Row, before: Row, fields: readonly string[]): Row {
  const out: Row = { ...row };
  for (const f of fields) {
    if (f in before) out[f] = before[f];
    else delete out[f];
  }
  return out;
}

/** Passwords of agents, installers and staff are stored hashed; a hidden or empty one keeps what is stored. */
function hashPasswords(incoming: Row[], stored: unknown): Row[] {
  const old = new Map((Array.isArray(stored) ? (stored as Row[]) : []).map((r) => [r?.id, r]));
  return incoming.map((row) => {
    if (!row || !("password" in row)) return row;
    const before = old.get(row.id);
    const value = row.password;
    if (value === HIDDEN_PASSWORD || ((value === null || value === "") && before && isHashed(before.password))) {
      return before && "password" in before ? { ...row, password: before.password } : { ...row, password: null };
    }
    if (typeof value === "string" && value && !isHashed(value)) return { ...row, password: hashPassword(value) };
    return row;
  });
}

/** Whose data a browser holds: the business, who is signed in, and since which clearing. When it changes, the browser drops its copy. */
export function stateScope(session: Session): string {
  const id = currentTenantId() ?? "";
  const cleared = tenantData(id)?.clearedAt;
  return `${id}|${session.role}|${session.sub}${cleared ? `|${cleared}` : ""}`;
}

export const ADMIN_ONLY = new Set([
  "systemUsers", "rolePermissions", "subscription", "commissionSettings", "smsSettings", "whatsappSettings",
  "domainSettings", "paymentSettings", "masterPortal", "routerCleanup", "branding", "routerSettings",
  "region", "notificationSettings", "routerAlertState", "communityLinks", "winbackSettings", "offerLog", "offerOptOuts",
  "senderNames", "paymentAccounts", "agentPermissionDefaults", "agentSettingsDefaults", "agentSummaries", "agentSummarySent", "agentActivity", "agentChats", "agentPayoutSchedule", "agentPayouts", "applicationFiles", "networkMap", "stockAlertState", "freeTrials", "ipBindings", "unusedVouchers", "runningOut", "greetingSends", "greetingAuto", "ownerTexts", "subscriptionTexted",
]);
const WITH_PASSWORDS = new Set(["agents", "installers", "systemUsers"]);

type Row = Record<string, unknown> & { id?: string };

export function canRead(session: Session, key: string) {
  if (installerKeyHidden(session, key)) return false;
  if (key === "devicePhotos") return false; // pictures: one at a time through /api/routers/device-photo
  if (key === "portalAds" || key === "ownInvoices") return false; // read through /api/business/adverts and /invoices
  if (key === "closedNotices") return false; // who closed which notice: the server leaves those out by itself
  if (key === "greetingSends") return false; // holds hidden numbers of online buyers: read through /api/greetings
  if (session.st) {
    const staff = staffOf(session);
    return !!staff && staffCanRead(staff, key);
  }
  return session.role === "admin" || !ADMIN_ONLY.has(key);
}

/** Written by the server only: past sales, points and the network map (/api/routers/map). */
const SERVER_ONLY = new Set(["closedNotices", "portalAds", "ownInvoices", "salesHistory", "loyaltyPoints", "networkMap", "devicePhotos", "stockAlertState", "freeTrials", "agentVoucherAlertLog", "unusedVouchers", "runningOut", "greetingSends", "greetingAuto", "portalWish", "offerOptOuts", "wifiReach", "ownerTexts", "subscriptionTexted"]);

export function canWrite(session: Session, key: string) {
  if (SERVER_ONLY.has(key) || installerKeyLocked(session, key) || moneyKeyLocked(session, key) || (defaultLoginLocked(key) && onDefaultLogin(session))) return false;
  // A business set up for its owner: Configuration, and what the installer kept back.
  if (session.role === "admin" && !session.via && !session.sup && clientKeyLocked(getTenant(session.tid ?? ""), key)) return false;
  if (session.st) {
    const staff = staffOf(session);
    return !!staff && staffCanWrite(staff, key);
  }
  if (session.role === "admin") return true;
  // Agents read the policy, the revenue day (their totals use it) and the alert rules, but never change them.
  return !ADMIN_ONLY.has(key) && !AGENT_READS_ONLY.has(key);
}
const AGENT_READS_ONLY = new Set(["hotspotPolicySettings", "revenueSettings", "alertRules", "loyaltySettings", "voucherCleanup", "installers"]);

/** Lists this person may not change, so their screen doesn't try to save them (and get refused) on every page. */
export function readOnlyKeys(session: Session, saved: string[]): string[] {
  return [...new Set([...saved, "agentPayouts", "commissionSettings", ...ADMIN_ONLY, ...AGENT_READS_ONLY, ...SERVER_ONLY])].filter((key) => !canWrite(session, key));
}

/** What this session is allowed to see of a slice's value. */
/** Sticker passwords on router rows: admin only. */
const ROUTER_SECRETS = ["labelAdminPassword", "labelWifiPassword", "wifiPassword"] as const;
/** System users who do not work on routers also never get the router's API and RADIUS passwords. */
const STAFF_ROUTER_SECRETS = [...ROUTER_SECRETS, "apiPassword", "radiusSecret"] as const;

/** Router passwords: the owner, and system users who work on routers (Customer Support keeps them to help customers). */
function hidesRouterSecrets(session: Session): boolean {
  if (session.role !== "admin") return true;
  if (!session.st) return false;
  const staff = staffOf(session);
  return !staff || (!staffConfigures(staff) && staffRoleOf(staff) !== "customer-support");
}
const secretFieldsFor = (session: Session): readonly string[] => (session.st ? STAFF_ROUTER_SECRETS : ROUTER_SECRETS);

export function redactForRead(session: Session, key: string, value: unknown) {
  // An agent sees only their own router(s), and the users, packages and vouchers on them.
  const agentLimit = agentScope(session);
  if (agentLimit) value = filterByScope(agentLimit, key, value);
  if (session.st) {
    const staff = staffOf(session);
    value = staff ? filterForStaff(staff, key, value) : [];
    if (key === "systemUsers" && Array.isArray(value)) {
      // An Administrator manages system users but never sees their passwords.
      return (value as Row[]).map((row) => (row && "password" in row ? { ...row, password: isHashed(row.password) ? HIDDEN_PASSWORD : row.password ? HIDDEN_PASSWORD : null } : row));
    }
  }
  // Points of the customers they can see, not of everyone.
  if (key === "loyaltyPoints" && (agentLimit || session.st) && value && !Array.isArray(value)) {
    const users = redactForRead(session, "activeUsers", getState("activeUsers")?.value ?? []) as Row[];
    const mine = new Set((Array.isArray(users) ? users : []).map((u) => loyaltyKey(String(u.voucherUsername ?? ""), String(u.macAddress ?? ""))));
    value = Object.fromEntries(Object.entries(value).filter(([k]) => mine.has(k)));
  }
  // Online buyers' numbers belong to the platform (super admin), not to the business or its agents.
  if ((key === "vouchers" || key === "salesHistory") && !session.sup && Array.isArray(value)) {
    value = (value as Row[]).map((row) => (row && row.saleType === "Online" && row.redeemerPhone ? { ...row, redeemerPhone: null } : row));
  }
  if (key === "routers" && hidesRouterSecrets(session) && Array.isArray(value)) {
    const fields = secretFieldsFor(session);
    return (value as Row[]).map((row) => {
      if (!row || !fields.some((f) => f in row)) return row;
      const copy = { ...row };
      for (const f of fields) delete copy[f];
      return copy;
    });
  }
  if (!WITH_PASSWORDS.has(key) || !Array.isArray(value)) return value;
  return (value as Row[]).map((row) => {
    if (!row || !("password" in row)) return row;
    if (session.role !== "admin" && row.id !== session.sub) return { ...row, password: null };
    return isHashed(row.password) ? { ...row, password: HIDDEN_PASSWORD } : row;
  });
}

/** Keep stored passwords when a non-admin saves a list that contains them. */
type Vouch = Row & { code?: string; activatedAtMs?: number; serverIssuedMs?: number; firstRouterIp?: string };

/** Extra time and data, pause, block, "sold by hand" and "given for free" are set through /api/customers/action and /api/vouchers/action only; the end time moves with them. */
function keepServerFields(row: Vouch, before: Vouch | undefined): Vouch {
  const out: Vouch = { ...row };
  for (const f of ["extraSeconds", "extraBytes", "hold", "secondsUsed", "lastSeenMs", "moveUntilMs", "moveAllowed", "moves", "lowTold", "autoRenew", "addedTo", "changes"] as const) {
    if (before && before[f] !== undefined) out[f] = before[f];
    else if (before) delete out[f];
  }
  // A tab that has not heard yet that it was renewed does not end it again.
  const extra = (v: Vouch) => (Number(v.extraSeconds) || 0) + (Number(v.extraBytes) || 0);
  if (before && row.status === "Expired" && before.status !== "Expired" && extra(before) > extra(row)) out.status = before.status;
  // Its time and data are on another voucher: a tab that still shows it as available does not make it usable again.
  if (before?.addedTo) {
    out.status = before.status;
    if (before.usedAtMs !== undefined) out.usedAtMs = before.usedAtMs;
  }
  // Which phone has it is decided by sign-ins: a tab that still knows the old phone does not give it back.
  if (before?.boundMac) out.boundMac = before.boundMac;
  // A tab that has not heard yet that it was marked as sold (or put back) does not undo that.
  if (before && row.soldByHandMs !== before.soldByHandMs) {
    for (const f of ["soldByHandMs", "status", "usedAtMs", "saleType"] as const) {
      if (before[f] !== undefined) out[f] = before[f];
      else delete out[f];
    }
  }
  // The same for one marked as given for free (or counted again): only the server changes that.
  if (before && (before.freeByHand || row.freeByHand)) {
    for (const f of ["freeByHand", "saleType"] as const) {
      if (before[f] !== undefined) out[f] = before[f];
      else delete out[f];
    }
  }
  if (before?.activatedAtMs && before.expiresAtMs && row.activatedAtMs === before.activatedAtMs) out.expiresAtMs = before.expiresAtMs;
  return out;
}

/** A stale save must not undo what the server itself just did to vouchers (a purchase issued a code, a login started its clock). */
function reconcileVouchers(incoming: Vouch[], stored: unknown): Vouch[] {
  const old = Array.isArray(stored) ? (stored as Vouch[]) : [];
  const byCode = new Map(incoming.map((v) => [String(v.code).toLowerCase(), v]));
  const oldByCode = new Map(old.map((o) => [o.code, o]));
  // A code is used once only: a new voucher with a code that is already taken (also in other letters) is not saved.
  const taken = new Set(old.map((o) => String(o.code).toLowerCase()));
  const rows = incoming.filter((row) => {
    if (!row || oldByCode.has(row.code)) return !!row;
    const code = String(row.code).toLowerCase();
    if (taken.has(code)) return false;
    taken.add(code);
    return true;
  });
  const result = rows.map((row) => {
    const before = oldByCode.get(row.code);
    const v = keepServerFields(row, before);
    if (before?.activatedAtMs && !v.activatedAtMs) {
      return { ...v, activatedAtMs: before.activatedAtMs, expiresAtMs: before.expiresAtMs, bytesUsed: before.bytesUsed, status: before.status, ...(before.firstRouterIp ? { firstRouterIp: before.firstRouterIp } : {}) };
    }
    if (before?.firstRouterIp && !v.firstRouterIp) return { ...v, firstRouterIp: before.firstRouterIp };
    return v;
  });
  const recent = Date.now() - 5 * 60 * 1000;
  for (const o of old) {
    if (o.serverIssuedMs && o.serverIssuedMs > recent && !byCode.has(String(o.code).toLowerCase())) result.unshift(o);
  }
  return result;
}

/** Wallets move only through the server (purchases, top-ups, adjustments): a save of the list keeps each stored balance. */
function keepWallets(incoming: unknown, stored: unknown): unknown {
  if (!Array.isArray(incoming) || !Array.isArray(stored)) return incoming;
  const old = new Map((stored as Row[]).filter(Boolean).map((r) => [r.id, r]));
  return (incoming as Row[]).map((r) => {
    const before = r && old.get(r.id);
    return before ? { ...r, walletBalance: Number(before.walletBalance) || 0 } : r;
  });
}

/** New activity entries get who did them, so a system user with some routers sees only theirs and their agents'. */
function stampActivity(session: Session, incoming: unknown, stored: unknown): unknown {
  if (!Array.isArray(incoming)) return incoming;
  const old = new Map((Array.isArray(stored) ? (stored as Row[]) : []).map((r) => [String(r?.id ?? ""), r]));
  const by = session.sup ? "super" : session.via === "installer" ? "installer" : session.st ? `staff:${session.sub}` : session.role === "agent" ? `agent:${session.sub}` : "owner";
  const stamped = (incoming as Row[]).map((r) => {
    if (!r || r.by) return r;
    // A screen that sends its whole list does not know who the older ones were by: that stays as saved.
    const saved = old.get(String(r.id ?? ""));
    return !saved ? { ...r, by } : saved.by ? { ...r, by: saved.by } : r;
  });
  // Entries the server wrote (voucher logins) that this copy has not seen yet are kept, unless the log is being cleared.
  if (stamped.length === 0) {
    if (old.size > 0) addAudit({ type: "log-cleared", text: `Cleared the activity log (${old.size} ${old.size === 1 ? "entry" : "entries"})`, actor: session.email });
    return stamped;
  }
  const have = new Set(stamped.map((r) => String(r?.id ?? "")));
  const missed = (Array.isArray(stored) ? (stored as Row[]) : []).filter((r) => r?.by === "system" && !have.has(String(r.id ?? "")));
  if (missed.length === 0) return stamped;
  const at = (r: Row) => Number(String(r?.id ?? "").split("-")[1]) || 0;
  return [...missed, ...stamped].sort((x, y) => at(y) - at(x));
}

export function mergeForWrite(session: Session, key: string, incoming: unknown, stored: unknown) {
  if (key === "agents") incoming = keepWallets(incoming, stored);
  if (key === "agents" && Array.isArray(incoming)) incoming = keepSignIns(incoming as Row[], stored);
  if (key === "activityLog") incoming = stampActivity(session, incoming, stored);
  // An agent's save never changes or removes rows for routers that are not theirs.
  const agentLimit = agentScope(session);
  if (agentLimit) incoming = mergeByScope(agentLimit, key, incoming, stored);
  if (session.st) {
    const staff = staffOf(session);
    if (staff) {
      incoming = mergeForStaff(staff, key, incoming, stored);
      // Entries they cannot see were kept; put the log back in time order (newest first; ids carry the time).
      if (key === "activityLog" && Array.isArray(incoming)) {
        const at = (r: Row) => Number(String(r?.id ?? "").split("-")[1]) || 0;
        incoming = [...(incoming as Row[])].sort((x, y) => at(y) - at(x));
      }
      // A router they just added is theirs from now on.
      if (key === "routers") {
        const users = giveNewRoutersTo(staff, incoming, stored, getState("systemUsers")?.value);
        if (users) setState("systemUsers", users, `staff:${staff.id}`);
      }
      // Roles that do not set up routers keep each router's own settings as stored.
      if (key === "routers" && !staffConfigures(staff) && Array.isArray(incoming)) incoming = limitNonAdmin("routers", incoming as Row[], stored);
      // Nobody but the owner can make a system user the owner or change the owner's row.
      if (key === "systemUsers" && Array.isArray(incoming)) incoming = keepOwnerRow(incoming as Row[], stored);
    }
  }
  if (key === "routers" && session.role === "admin" && !session.via && !session.sup && Array.isArray(incoming) && isHandedOverClient(getTenant(session.tid ?? ""))) incoming = clientRouters(incoming as Row[], stored);
  const result = mergeForWriteInner(session, key, incoming, stored);
  return WITH_PASSWORDS.has(key) && Array.isArray(result) ? hashPasswords(result as Row[], stored) : result;
}

function keepOwnerRow(incoming: Row[], stored: unknown): Row[] {
  const old = Array.isArray(stored) ? (stored as Row[]) : [];
  const owner = old.filter((r) => r?.isOwner);
  const rest = incoming.filter((r) => r && !r.isOwner && !owner.some((o) => o.id === r.id));
  return [...owner, ...rest];
}

function perm(agentId: string, key: string) {
  const list = getState("agents")?.value;
  const me = Array.isArray(list) ? (list as Row[]).find((a) => a?.id === agentId) : null;
  // The business's own agent account has every permission, whatever is stored on it.
  if (me?.isDefault === true) return "Allowed";
  return String(((me?.permissions ?? {}) as Record<string, unknown>)[key] ?? "");
}

function isDefaultAgent(agentId: string) {
  const agents = getState("agents")?.value;
  return Array.isArray(agents) && (agents as Row[]).some((a) => a?.id === agentId && a.isDefault === true);
}

/** Rows that went missing from a saved list, put back (all of them, or those `keep` says). */
function keepMissing(incoming: Row[], stored: unknown, idOf: (r: Row) => string, keep: (r: Row) => boolean = () => true): Row[] {
  const have = new Set(incoming.filter(Boolean).map(idOf));
  const missing = (Array.isArray(stored) ? (stored as Row[]) : []).filter((r) => r && !have.has(idOf(r)) && keep(r));
  return missing.length ? [...incoming, ...missing] : incoming;
}

/** Agents (and installers) save the shared lists from their portal, but cannot give themselves money or control. */
function limitNonAdmin(key: string, incoming: Row[], stored: unknown, agentId?: string): Row[] {
  // The business's own agent account sets packages up like the owner does.
  if (key === "packages" && agentId && isDefaultAgent(agentId)) return incoming;
  const oldRows = Array.isArray(stored) ? (stored as Row[]) : [];
  const idOf = (r: Row) => String((key === "routers" ? r?.ip : r?.id) ?? "");
  const old = new Map(oldRows.map((r) => [idOf(r), r]));
  const locked = key === "agents" ? AGENT_LOCKED : key === "routers" ? ROUTER_LOCKED : PACKAGE_LOCKED;
  const seen = new Set<string>();
  const out = incoming.map((row) => {
    if (!row) return row;
    const before = old.get(idOf(row));
    seen.add(idOf(row));
    if (!before) {
      if (key === "agents") {
        // A new agent added from an agent's portal (an invited manager) starts Pending, with no rights
        // and an empty wallet, until the owner approves them. Agents who may not invite add nobody.
        if (!agentId) return { ...row, walletBalance: 0 };
        if (perm(agentId, "agentManagement.inviteManager") !== "Allowed") return null;
        const fresh: Row = { ...row };
        for (const f of AGENT_LOCKED) delete fresh[f];
        const me = old.get(agentId);
        return { ...fresh, role: "Manager", status: "Pending", permissions: {}, isDefault: false, assignedAdminId: agentId, routerIp: me?.routerIp ?? null, walletBalance: 0 };
      }
      if (key === "packages" && agentId) {
        // A package an agent makes waits, hidden, until the owner approves it (and its price).
        if (perm(agentId, "packages.create") !== "Allowed") return null;
        return { ...row, agentId, status: "Hidden", pendingApproval: true };
      }
      return row;
    }
    if (key === "packages" && agentId && before.pendingApproval === true) {
      // Still waiting: the agent may fix it (price too), but cannot show it or approve it.
      return { ...row, status: before.status, pendingApproval: true };
    }
    const kept = keepFields(row, before, key === "packages" ? [...locked, "pendingApproval"] : locked);
    if (key === "agents") {
      // Wallets move only on the server: vouchers bought (charged when saved) and top-ups the owner approves.
      kept.walletBalance = Number(before.walletBalance) || 0;
      // Sign-in details: an agent changes only their own (and agents they look after), and only what
      // the owner allowed (Agent page -> Access: "Can change their own password / email").
      if (agentId) {
        const perms = (before.permissions ?? {}) as Record<string, string>;
        const own = idOf(row) === agentId;
        const manages = String(before.assignedAdminId ?? "") === agentId;
        if (!manages && (!own || (before.isDefault !== true && perms["settings.changePassword"] !== "Allowed"))) {
          if ("password" in before) kept.password = before.password; else delete kept.password;
        }
        if (!manages && (!own || (before.isDefault !== true && perms["settings.editProfile"] !== "Allowed"))) {
          for (const f of ["email", "phone", "whatsapp"]) if (f in before) kept[f] = before[f]; else delete kept[f];
        }
      }
    }
    return kept;
  });
  // Deleting a package needs its permission: one for their own packages, another for the business's.
  if (key === "packages" && agentId) {
    return keepMissing(out.filter((r): r is Row => r !== null), oldRows, idOf, (r) => perm(agentId, r.agentId === agentId ? "packages.disableDelete" : "packages.disableDeletePushed") !== "Allowed");
  }
  // Nothing the portal saves can delete routers or agents.
  if (key === "routers" || key === "agents") for (const r of oldRows) if (r && !seen.has(idOf(r))) out.push(r);
  return out.filter((r): r is Row => r !== null);
}

function mergeForWriteInner(session: Session, key: string, incoming: unknown, stored: unknown) {
  if (session.role !== "admin" && (key === "agents" || key === "routers" || key === "packages") && Array.isArray(incoming)) {
    incoming = limitNonAdmin(key, incoming as Row[], stored, session.role === "agent" ? session.sub : undefined);
  }
  if (key === "vouchers" && Array.isArray(incoming)) incoming = dropUnpaidVouchers(incoming as Row[], stored);
  if (key === "vouchers" && session.role === "agent" && Array.isArray(incoming)) {
    incoming = chargeAgentForNewVouchers(session, incoming as Row[], stored);
    // Deleting vouchers needs its permission; without it the ones that went missing stay.
    if (perm(session.sub, "voucher.cancel") !== "Allowed") incoming = keepMissing(incoming as Row[], stored, (r) => String(r.code ?? "").toLowerCase());
  } else if (key === "vouchers" && Array.isArray(incoming)) {
    incoming = chargeWalletAgentsForOwnerVouchers(session, incoming as Row[], stored);
  }
  if (key === "vouchers" && Array.isArray(incoming)) return reconcileVouchers(incoming as Vouch[], stored);
  if (key === "routers" && hidesRouterSecrets(session) && Array.isArray(incoming)) {
    // Their copy has no router passwords (hidden on read): keep the stored ones.
    const fields = secretFieldsFor(session);
    const old = new Map((Array.isArray(stored) ? (stored as Row[]) : []).map((r) => [r?.ip, r]));
    return (incoming as Row[]).map((row) => {
      const before = row && old.get(row.ip);
      if (!before) return row;
      const keep: Row = {};
      for (const f of fields) if (f in before) keep[f] = before[f];
      return { ...row, ...keep };
    });
  }
  if (session.role === "admin" || !WITH_PASSWORDS.has(key) || !Array.isArray(incoming)) return incoming;
  const old = new Map((Array.isArray(stored) ? (stored as Row[]) : []).map((r) => [r.id, r]));
  return (incoming as Row[]).map((row) => {
    const before = row && old.get(row.id);
    if (!before || !("password" in before)) return row;
    return row.id === session.sub ? row : { ...row, password: before.password };
  });
}
