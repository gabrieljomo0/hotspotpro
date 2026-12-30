// Passwords and sessions.
//
// - Passwords are stored as scrypt hashes (never as plain text).
// - A session is a signed cookie: base64url(payload).HMAC-SHA256 signature.
//   The signing secret is HOTSPOTPRO_SESSION_SECRET, or — if that isn't set —
//   a random one created once and kept in data/secret.key. Because the cookie
//   is self-contained it can be checked anywhere (the page guard in proxy.ts
//   and every API route) without touching the database.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { installerMode, installerOf } from "./installerAccess";
import { listOf } from "./directory";
import { temporaryAccessEnded } from "./agentAccess";
import { DEVICE_COOKIE, deviceBlocked, deviceId } from "./agentSignIns";
import { findAccountByLogin, DATA_DIR, type AccountRecord, createTenant, findAccountByEmail, getTenant, listAccounts, platformSettings, saveAccount, tenantData, updateTenant } from "./store";

/** Set for the super admin while "viewing as" one business, and for an installer inside a client's business. */
export const VIEW_COOKIE = "hotspotpro_view";
/** The same, for one tab only (frontend/lib/tabView.ts). */
const VIEW_HEADER = "x-hsp-view";
export const SESSION_COOKIE = "hotspotpro_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;
/** Signed out after this long with no activity from the person (clicks, typing, scrolling; not background refreshes). */
export const IDLE_SECONDS = 30 * 60;

export type Role = "admin" | "agent" | "installer";
export type Session = {
  sub: string;
  role: Role;
  email: string;
  exp: number;
  /** The business (tenant) this person belongs to. */
  tid?: string;
  /** True for the platform's super admin (their role is still "admin" inside their own business). */
  sup?: boolean;
  /** True for an installer account (works for many clients, belongs to no business). */
  ins?: boolean;
  /** Set (never signed) when an installer is working inside a client's business right now. */
  via?: "installer";
  /** With via: the owner gave view-only help access. */
  ro?: boolean;
  /** A system user of this business (sub is their id in systemUsers; role and sites are read from there). */
  st?: boolean;
  /** When the person was last active (seconds). Renewed by /api/auth/activity; see IDLE_SECONDS. */
  lat?: number;
};

// ---- passwords ------------------------------------------------------------

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** The same off the main thread: a rush of people signing up does not hold up everybody else. */
export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await new Promise<Buffer>((resolve, reject) => crypto.scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key))));
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

/** The same check off the main thread: many people signing in at once do not hold up everybody else. */
export async function verifyPasswordAsync(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await new Promise<Buffer>((resolve, reject) => crypto.scrypt(password, Buffer.from(saltHex, "hex"), expected.length, (error, key) => (error ? reject(error) : resolve(key))));
  return crypto.timingSafeEqual(actual, expected);
}

/** Constant-time comparison for plain strings (agent / installer passwords). */
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** The super admin: the first account ever made on this installation. */
export function superAdminExists(): boolean {
  ensureAdminAccount();
  return listAccounts().some((a) => a.role === "superadmin");
}

/** Make an account and the business it owns. The first account on a fresh install is the super admin. */
export function createAccountWithBusiness(input: {
  email: string;
  phone?: string;
  password: string;
  /** Made with hashPasswordAsync already. */
  passwordHash?: string;
  name?: string;
  businessName?: string;
  role: "admin" | "superadmin";
  id?: string;
}): AccountRecord {
  const id = input.id ?? `admin-${crypto.randomBytes(4).toString("hex")}`;
  const tenant = createTenant({ name: input.businessName || input.name || input.email || input.phone || "", ownerAccountId: id });
  const account: AccountRecord = {
    id,
    email: (input.email ?? "").trim().toLowerCase(),
    passwordHash: input.passwordHash ?? hashPassword(input.password),
    role: input.role,
    tenantId: tenant.id,
    createdAt: new Date().toISOString(),
    name: input.name,
    businessName: input.businessName || undefined,
    ...(input.phone ? { phone: input.phone, whatsapp: input.phone } : {}),
  };
  saveAccount(account);
  return account;
}

/**
 * A super admin account made from the .env settings, but ONLY when the server's owner has
 * explicitly set HOTSPOTPRO_ADMIN_PASSWORD. Otherwise a fresh install has no account at all
 * and the first visitor creates the super admin on the sign-up page (see auth/register).
 * There is deliberately no built-in default password: a public site must never ship one.
 */
export function ensureAdminAccount() {
  if (listAccounts().length > 0) return;
  const password = process.env.HOTSPOTPRO_ADMIN_PASSWORD;
  if (!password) return;
  createAccountWithBusiness({
    id: "admin-1",
    email: process.env.HOTSPOTPRO_ADMIN_EMAIL || "admin@hotspotpro.com",
    password,
    name: "Super admin",
    role: "superadmin",
  });
}

/** Is a business allowed to sign in / be served right now? */
export function tenantAllowed(tenantId: string | undefined | null): boolean {
  if (!tenantId) return false;
  const tenant = getTenant(tenantId);
  return !!tenant && tenant.status === "active";
}

export function signupOpen(): boolean {
  return !superAdminExists() || platformSettings().signupOpen;
}
void updateTenant;

export async function verifyAdmin(email: string, password: string) {
  ensureAdminAccount();
  const account = findAccountByLogin(email);
  // Always do the hashing work so a wrong email takes as long as a wrong password.
  const ok = await verifyPasswordAsync(password, account?.passwordHash ?? "scrypt$00$00");
  return account && ok ? account : null;
}

// ---- sessions -------------------------------------------------------------

let cachedSecret: string | null = null;

/** A 32-byte key for one purpose, made from the server's secret (vault.ts). */
export function deriveKey(purpose: string): Buffer {
  return crypto.createHmac("sha256", secret()).update(`hotspotpro:${purpose}`).digest();
}

function secret(): string {
  if (process.env.HOTSPOTPRO_SESSION_SECRET) return process.env.HOTSPOTPRO_SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  const file = path.join(DATA_DIR, "secret.key");
  try {
    cachedSecret = fs.readFileSync(file, "utf8").trim();
    if (cachedSecret) return cachedSecret;
  } catch {
    /* create it below */
  }
  cachedSecret = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
  return cachedSecret;
}

function sign(payload: string) {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(input: { sub: string; role: Role; email: string; tid?: string; sup?: boolean; ins?: boolean; st?: boolean }): string {
  const now = Math.floor(Date.now() / 1000);
  return signSession({ ...input, exp: now + SESSION_SECONDS, lat: now });
}

function signSession(session: Session): string {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** No activity for IDLE_SECONDS. Sessions made before idle sign-out existed count from when they began. */
function isIdle(session: Session) {
  const last = session.lat ?? session.exp - SESSION_SECONDS;
  return Date.now() / 1000 - last > IDLE_SECONDS;
}

/** The same sign-in with its "last active" time set to now (the person is using the site). Null when it is no longer valid. */
export function renewedSessionToken(token: string | undefined | null): string | null {
  const session = readSessionToken(token);
  return session ? signSession({ ...session, lat: Math.floor(Date.now() / 1000) }) : null;
}

/** A properly signed, unexpired sign-in that ended only because the person was idle. */
export function sessionEndedIdle(token: string | undefined | null): boolean {
  const session = readSessionToken(token, true);
  return !!session && isIdle(session);
}

// ---- learner sessions (the Learn area) ---------------------------------------
// Signed with their own prefix so a learner token can never pass as a business session, and kept in
// their own cookie so signing in to learn does not touch a business owner's sign-in.

export const LEARNER_COOKIE = "hotspotpro_learner";
export const LEARNER_SECONDS = 60 * 60 * 24 * 30;

export function createLearnerToken(learnerId: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: learnerId, exp: Math.floor(Date.now() / 1000) + LEARNER_SECONDS })).toString("base64url");
  return `${payload}.${sign(`learner:${payload}`)}`;
}

export function learnerIdFromRequest(request: Request): string | null {
  const token = cookieFrom(request.headers.get("cookie"), LEARNER_COOKIE);
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(signature);
  const b = Buffer.from(sign(`learner:${payload}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { sub?: string; exp?: number };
    if (!data.sub || !data.exp || data.exp < Date.now() / 1000) return null;
    return data.sub;
  } catch {
    return null;
  }
}

export function learnerCookie(token: string, maxAge = LEARNER_SECONDS) {
  return { ...sessionCookie(token, maxAge), name: LEARNER_COOKIE };
}

// ---- shop accounts (name and phone, no password) ------------------------------

const SHOPPER_SECONDS = 60 * 60 * 24 * 180;
export function createShopperToken(id: string, device: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: id, dev: device, exp: Math.floor(Date.now() / 1000) + SHOPPER_SECONDS })).toString("base64url");
  return `${payload}.${sign(`shopper:${payload}`)}`;
}
export function shopperFromRequest(request: Request): { id: string; device: string } | null {
  const [payload, signature] = (cookieFrom(request.headers.get("cookie"), "hotspotpro_shopper") ?? "").split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(signature), b = Buffer.from(sign(`shopper:${payload}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { sub?: string; dev?: string; exp?: number };
    return d.sub && d.dev && d.exp && d.exp > Date.now() / 1000 ? { id: d.sub, device: d.dev } : null;
  } catch {
    return null;
  }
}
export const shopperCookie = (token: string, maxAge = SHOPPER_SECONDS) => ({ ...sessionCookie(token, maxAge), name: "hotspotpro_shopper" });

export function readSessionToken(token: string | undefined | null, allowIdle = false): Session | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    if (!session.exp || session.exp < Date.now() / 1000) return null;
    if (!allowIdle && isIdle(session)) return null;
    return session;
  } catch {
    return null;
  }
}

function cookieFrom(header: string | null, name: string) {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) {
      // A damaged cookie is no cookie: it must not lock this browser out with an error on every page.
      try { return decodeURIComponent(rest.join("=")); } catch { return undefined; }
    }
  }
  return undefined;
}

/** This phone's or computer's own id, given at an agent's first sign-in on it. */
export function deviceFromRequest(request: Request): string | undefined {
  const id = cookieFrom(request.headers.get("cookie"), DEVICE_COOKIE);
  return id && /^dev-[a-z0-9]{6,40}$/.test(id) ? id : undefined;
}

export function sessionFromRequest(request: Request): Session | null {
  const raw = readSessionToken(cookieFrom(request.headers.get("cookie"), SESSION_COOKIE));
  // Agents and staff of a business that was emptied after they signed in no longer exist.
  if (raw?.tid && (raw.role === "agent" || raw.st)) {
    const emptied = tenantData(raw.tid)?.emptiedAt;
    if (emptied && Date.parse(emptied) > (raw.exp - SESSION_SECONDS) * 1000) return null;
  }
  // An agent is signed out on their very next request (not only at their next sign-in) when they
  // are deleted, no longer Active, have their dashboard switched off, were logged out of every device
  // after this session began, their temporary access ended, or the business is suspended.
  if (raw && raw.role === "agent" && raw.tid) {
    type A = { id: string; role?: string; assignedAdminId?: string | null; devices?: unknown; status?: string; portalAccessEnabled?: boolean; forcedLogoutAt?: string | number | null; accessType?: string | null; accessUntilMs?: number | null };
    const list = listOf<A>(raw.tid, "agents");
    const agent = list.find((a) => a.id === raw.sub);
    if (list.length > 0 && !agent) return null;
    if (agent) {
      if (temporaryAccessEnded(agent)) return null;
      if (agent.status && agent.status !== "Active") return null;
      if (agent.portalAccessEnabled === false) return null;
      const device = deviceFromRequest(request) ?? deviceId(request.headers.get("user-agent") ?? "");
      if (deviceBlocked(agent, device) || list.some((a) => a?.role === "Associate Admin" && a.assignedAdminId === raw.sub && deviceBlocked(a, device))) return null;
      const out = agent.forcedLogoutAt ? new Date(agent.forcedLogoutAt).getTime() : NaN;
      const began = (raw.exp - SESSION_SECONDS) * 1000;
      if (Number.isFinite(out) && out > began) return null;
    }
    const tenant = getTenant(raw.tid);
    if (tenant && tenant.status !== "active") return null;
  }
  // A system user who chose a new password is signed out everywhere else.
  if (raw?.st && raw.tid) {
    const out = Date.parse(listOf<{ id: string; signedOutAt?: string }>(raw.tid, "systemUsers").find((u) => u?.id === raw.sub)?.signedOutAt ?? "");
    if (out > (raw.exp - SESSION_SECONDS) * 1000) return null;
  }
  if (raw && raw.role !== "agent" && !raw.st) {
    const out = Date.parse(listAccounts().find((a) => a.id === raw.sub)?.signedOutAt ?? "");
    if (out > (raw.exp - SESSION_SECONDS) * 1000) return null;
  }
  // An installer who opened a client's business: for this request they act as its owner, but only
  // while that business is still being set up by them or its owner has help access open (checked
  // every time, so it ends the moment the owner closes it or it runs out).
  // Any business owner can be an installer for clients (older installer-only accounts too). A super
  // admin is one too, but only inside client sites they built themselves; any other business they
  // open is "View as" from the platform area, so their view cookie keeps that meaning there. Once it is handed
  // over it is like any other business to them: full access, without asking the client.
  if (!raw || raw.st || !((raw.role === "installer" && raw.ins) || raw.role === "admin")) return raw;
  const viewing = openedBusiness(request, raw);
  if (raw.sup) {
    const site = viewing ? getTenant(viewing) : null;
    if (installerOf(site) !== raw.sub || site?.handover !== "setup") return raw;
  }
  const mode = viewing ? installerMode(raw.sub, viewing) : null;
  if (!viewing || !mode) return raw;
  return { ...raw, role: "admin", tid: viewing, via: "installer", ro: mode === "view" || undefined };
}

/** The request's sign-in ended only because nobody used it for IDLE_SECONDS. */
export function endedIdle(request: Request): boolean {
  return sessionEndedIdle(cookieFrom(request.headers.get("cookie"), SESSION_COOKIE));
}

/** The request's sign-in, renewed as "active now"; null when it is no longer valid. */
export function renewedSessionFromRequest(request: Request): string | null {
  return renewedSessionToken(cookieFrom(request.headers.get("cookie"), SESSION_COOKIE));
}

/** The session as signed, without an installer's client access applied. */
export function rawSessionFromRequest(request: Request): Session | null {
  return readSessionToken(cookieFrom(request.headers.get("cookie"), SESSION_COOKIE));
}

/** Only the super admin: the signed-in session if it is one, else null. */
export function superSession(request: Request): Session | null {
  const session = sessionFromRequest(request);
  if (!session || !session.sup || session.role !== "admin") return null;
  // The account must still exist and still be a super admin (the cookie alone is not enough).
  // Matched by account id, so changing the sign-in email does not sign the super admin out.
  const account = listAccounts().find((a) => a.id === session.sub);
  return account && account.role === "superadmin" ? session : null;
}

/** The business a super admin is currently "viewing as" (set by the View-as button), if any. */
export function viewTenantFromRequest(request: Request): string | null {
  return openedBusiness(request, rawSessionFromRequest(request)) ?? null;
}

/**
 * The business this request asks for. A super admin's tab names its own (a header; ?as= where a header cannot be
 * sent, for reading only), so several can be open side by side. Everyone else, and other tabs: the view cookie.
 */
function openedBusiness(request: Request, raw: Session | null): string | undefined {
  if (raw?.sup) {
    const tab = request.headers.get(VIEW_HEADER) || (request.method === "GET" ? new URL(request.url).searchParams.get("as") : null);
    if (tab) return tab;
  }
  return cookieFrom(request.headers.get("cookie"), VIEW_COOKIE);
}

export function sessionCookie(token: string, maxAge = SESSION_SECONDS) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.HOTSPOTPRO_INSECURE_COOKIES !== "1",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

// ---- simple login rate limit (per email + IP) -------------------------------

const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 10;

export function tooManyAttempts(key: string): boolean {
  const entry = attempts.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    attempts.delete(key);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}
export function recordFailedAttempt(key: string) {
  if (attempts.size > 50_000) for (const [k, a] of attempts) if (attempts.size > 40_000 || Date.now() - a.first > WINDOW_MS) attempts.delete(k); else break;
  const entry = attempts.get(key);
  if (!entry || Date.now() - entry.first > WINDOW_MS) attempts.set(key, { count: 1, first: Date.now() });
  else entry.count += 1;
}
export function clearAttempts(key: string) {
  attempts.delete(key);
}
