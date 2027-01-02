import { atLimit, clientIp, limited } from "@/server/limit";
import { randomBytes } from "node:crypto";
import { deviceFromRequest, verifyPasswordAsync } from "@/server/auth";
import { NextResponse } from "next/server";
import {
  clearAttempts,
  createSessionToken,
  recordFailedAttempt,
  safeEqual,
  sessionCookie,
  tenantAllowed,
  tooManyAttempts,
  verifyAdmin,
} from "@/server/auth";
import { findAgentById, listOf, scanAll } from "@/server/directory";
import { addAudit, findAccountByEmail, findAccountByLogin, getState, getTenant, phoneTail, saveAccount, withTenant } from "@/server/store";
import { accessBlockedMessage, agentSignInBlock } from "@/server/agentAccess";
import { recordAgentActivity } from "@/server/agentActivity";
import { DEVICE_BLOCKED_MESSAGE, deviceBlocked, deviceId, recordAgentSignIn } from "@/server/agentSignIns";
import { noteSignIn, signedInBefore } from "@/server/signInDevices";
import { staffRoleName, staffRoleOf, type StaffRow } from "@/server/staff";

type LoginBody = { email?: string; password?: string; agentId?: string; biz?: string };
type AgentRow = { id: string; email: string; password: string | null; status: string; role?: string; assignedAdminId?: string | null; isDefault?: boolean; portalLoginEnabled?: boolean; portalAccessEnabled?: boolean; accessType?: string | null; accessUntilMs?: number | null; phone?: string | null; whatsapp?: string | null };
type InstallerRow = { id: string; email: string; password: string | null; status: string };

// The sample agents and installers that come with the demo data all use this password.
// On a live (production) server they must never be able to sign in.
const DEMO_PASSWORD = "password123";
const isDemoLogin = (stored: string) => process.env.NODE_ENV === "production" && stored === DEMO_PASSWORD;
/** Agent / installer passwords are stored hashed; ones saved before hashing still match until next saved. */
async function passwordMatches(stored: string | null | undefined, given: string) {
  if (!stored || !given) return false;
  return stored.startsWith("scrypt$") ? verifyPasswordAsync(given, stored) : safeEqual(stored, given);
}
async function firstMatch<T extends { row: { password?: string | null } }>(found: T[], given: string): Promise<T | undefined> {
  for (const f of found) if (await passwordMatches(f.row.password, given)) return f;
  return undefined;
}
const DEMO_BLOCKED = "This is a sample account and is switched off on a live server. Ask the owner for a new password.";
const SUSPENDED = "This account has been suspended. Contact the platform administrator.";

function fail(message: string, status = 401, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ message, ...extra }, { status });
}

// One sign-in for everybody: business owners (admin), agents and installers.
export async function POST(request: Request) {
  let body: LoginBody;
  try {
    body = (await request.json()) as LoginBody;
  } catch {
    return fail("Invalid login request.", 400);
  }

  const password = body.password ?? "";
  const ip = clientIp(request);
  const linked = body.agentId ? findAgentById<AgentRow>(body.agentId, body.biz) : null;
  const email = (linked?.row.email ?? body.email ?? "").trim();
  const limiterKey = `${email.toLowerCase()}|${ip}`;

  if (!email || !password) return fail("Enter your email or phone number and your password.", 400);
  if (tooManyAttempts(limiterKey)) {
    console.log(`[auth] sign-in blocked for ${email}: too many attempts`);
    return fail("Too many attempts. Wait a few minutes and try again.", 429);
  }

  // Wrong passwords from one address, whatever names were tried. Many people can share one (a phone network), so it is high.
  if (atLimit(`login-wrong|${ip}`, 100, 10 * 60_000)) return fail("Too many attempts from here. Wait a few minutes and try again.", 429);

  // One account tried from many addresses at once (a network of bots): only a phone or computer this person used before
  // gets a try, so the bots cannot go on and cannot lock the person out either.
  const everywhere = `login-account|${email.toLowerCase()}`;
  if (atLimit(everywhere, 50, 10 * 60_000)) {
    const sameLogin = (row: { email?: string | null; phone?: string | null }) =>
      email.includes("@") ? (row.email ?? "").toLowerCase() === email.toLowerCase() : !!phoneTail(email) && phoneTail(String(row.phone ?? "")) === phoneTail(email);
    const account = findAccountByLogin(email);
    const people = [
      ...(account ? [{ id: account.id, tenantId: account.tenantId ?? "" }] : []),
      ...[...scanAll<StaffRow>("systemUsers"), ...scanAll<AgentRow>("agents")].filter((f) => sameLogin(f.row as AgentRow)).map((f) => ({ id: f.row.id, tenantId: f.tenant.id })),
    ];
    if (!signedInBefore(request, people)) return fail("Too many wrong passwords for this account. Sign in on a phone or computer you used before, or press Forgot password.", 429);
  }

  function done(token: string, payload: Record<string, unknown>, tenantId: string | null) {
    console.log(`[auth] signed in: ${email} (${String(payload.role)})`);
    addAudit({ type: "sign-in", text: `${email} signed in as ${String(payload.role)}`, tenantId, actor: email, ip });
    clearAttempts(limiterKey);
    const response = NextResponse.json({ success: true, ...payload });
    response.cookies.set(sessionCookie(token));
    return response;
  }

  // 1) Business owners and the super admin.
  if (!body.agentId) {
    const admin = await verifyAdmin(email, password);
    if (admin && admin.role === "installer") {
      // Installer-only accounts were replaced by Client Sites inside every normal account.
      return fail("Installer accounts are no longer used. Create a normal account; Client Sites is in its menu.", 403);
    }
    if (admin) {
      const isSuper = admin.role === "superadmin";
      if (!isSuper && !tenantAllowed(admin.tenantId)) {
        addAudit({ type: "sign-in-blocked", text: `${email} tried to sign in but the account is suspended`, tenantId: admin.tenantId, actor: email, ip });
        return fail(SUSPENDED, 403, { suspended: true });
      }
      saveAccount({ ...admin, lastLoginAt: new Date().toISOString() });
      const response = done(
        createSessionToken({ sub: admin.id, role: "admin", email: admin.email || admin.phone || "", tid: admin.tenantId, sup: isSuper || undefined }),
        { role: "admin", super: isSuper },
        admin.tenantId,
      );
      noteSignIn(request, response, admin);
      return response;
    }
  }

  // 2) System users the owner added under Settings > System Users (they use the admin dashboard).
  if (!body.agentId) {
    const sameLogin = (row: StaffRow) =>
      email.includes("@")
        ? (row.email ?? "").toLowerCase() === email.toLowerCase()
        : !!phoneTail(email) && phoneTail(String(row.phone ?? "")) === phoneTail(email);
    const staffHit = await firstMatch(scanAll<StaffRow>("systemUsers").filter((f) => !f.row.isOwner && !!f.row.password && sameLogin(f.row)), password);
    if (staffHit) {
      const { tenant, row: staff } = staffHit;
      if (tenant.status !== "active") return fail(SUSPENDED, 403, { suspended: true });
      if (staff.status === "Suspended") return fail("Your access has been switched off. Ask the business owner.", 403);
      const role = staffRoleOf(staff);
      const response = done(
        createSessionToken({ sub: staff.id, role: "admin", email: staff.email || staff.phone || email, tid: tenant.id, st: true }),
        { role: "admin", staff: { role, roleName: withTenant(tenant.id, () => staffRoleName(role)) } },
        tenant.id,
      );
      noteSignIn(request, response, { id: staff.id, tenantId: tenant.id, email: staff.email, name: (staff as { name?: string }).name });
      return response;
    }
  }

  // 3) Agents (including admins added under an owner's agent dashboard), found in whichever business they belong to.
  const agentMatches = body.agentId
    ? linked ? [linked] : []
    : scanAll<AgentRow>("agents").filter(
        (f) =>
          f.row.password !== null &&
          (email.includes("@")
            ? (f.row.email ?? "").toLowerCase() === email.toLowerCase()
            : !!phoneTail(email) && [f.row.phone, f.row.whatsapp].some((p) => phoneTail(String(p ?? "")) === phoneTail(email))),
      );
  const agentHit = await firstMatch(agentMatches, password);
  if (agentHit) {
    const { tenant, row: agent } = agentHit;
    if (isDemoLogin(password)) return fail(DEMO_BLOCKED, 403);
    if (tenant.status !== "active") return fail(SUSPENDED, 403, { suspended: true });
    if (agent.status !== "Active") {
      return fail(accessBlockedMessage(agent.status), 403, { agentStatus: agent.status });
    }
    return withTenant(tenant.id, () => {
      // Admin's switches: "agent sign-in on/off" and this agent's own dashboard access.
      const policy = getState("hotspotPolicySettings")?.value as { agentPortalEnabled?: boolean } | undefined;
      const blocked = agentSignInBlock(agent, policy?.agentPortalEnabled ?? true);
      if (blocked) return fail(blocked, 403);
      const known = deviceFromRequest(request);
      const userAgent = request.headers.get("user-agent") ?? "";
      if (deviceBlocked(agent as { devices?: unknown }, known ?? deviceId(userAgent))) return fail(DEVICE_BLOCKED_MESSAGE, 403);
      const device = known ?? `dev-${randomBytes(10).toString("hex")}`;
      const agents = listOf<AgentRow>(tenant.id, "agents");
      const owner =
        agent.role === "Associate Admin" && agent.assignedAdminId
          ? agents.find((a) => a.id === agent.assignedAdminId && a.isDefault)
          : undefined;
      const landingId = owner?.id ?? agent.id;
      try {
        recordAgentActivity(agent.id, "Sign-in", "Signed in to their agent dashboard");
        recordAgentSignIn(agent.id, userAgent, Date.now(), device);
      } catch (error) {
        console.error("[agent activity]", error);
      }
      const response = done(createSessionToken({ sub: landingId, role: "agent", email: agent.email, tid: tenant.id }), {
        role: "agent",
        agentId: landingId,
        memberId: agent.id,
      }, tenant.id);
      noteSignIn(request, response, { id: agent.id, tenantId: tenant.id, email: agent.email, name: (agent as { name?: string }).name }, { device });
      return response;
    });
  }

  recordFailedAttempt(limiterKey);
  limited(`login-wrong|${ip}`, 100, 10 * 60_000);
  limited(everywhere, 50, 10 * 60_000);
  console.log(
    `[auth] sign-in refused for ${email}: ${findAccountByEmail(email) ? "wrong password" : "no account with that email (and no matching agent)"}`,
  );
  void getTenant;
  return fail(body.agentId ? "The password is incorrect." : "The email address or password is incorrect.");
}
