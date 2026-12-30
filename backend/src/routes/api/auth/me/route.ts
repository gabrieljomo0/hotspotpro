import { NextResponse } from "next/server";
import { endedIdle, sessionFromRequest, viewTenantFromRequest } from "@/server/auth";
import { findAccountByLogin, getTenant, listAccounts } from "@/server/store";
import { onDefaultLogin } from "@/server/defaultLogin";
import { moneyLocked, payOffFor } from "@/server/moneyCode";
import { clientOffOf, installerOf, isHandedOverClient, mayInstall } from "@/server/installerAccess";
import { staffRoleName, scopeOf, staffOf, staffPerms, staffRoleOf } from "@/server/staff";
import { featuresFor, testingFor } from "@/server/features";
import { greetingsAllowed, mayGreet } from "@/server/greetings";
import { withTenant } from "@/server/store";

export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) {
    // Say when it ended because nobody used it for a while, so the sign-in page can explain.
    const idle = endedIdle(request);
    return NextResponse.json({ authenticated: false, ...(idle ? { reason: "idle" } : {}) }, { status: 401 });
  }
  if (session.st) {
    // A system user: their role and sites, read fresh from the owner's list.
    const tenant = session.tid ? getTenant(session.tid) : null;
    const staff = tenant ? withTenant(tenant.id, () => staffOf(session)) : null;
    if (!tenant || !staff) return NextResponse.json({ authenticated: false }, { status: 401 });
    const role = staffRoleOf(staff);
    const scope = withTenant(tenant.id, () => scopeOf(staff));
    return NextResponse.json({
      authenticated: true,
      role: "admin",
      id: staff.id,
      email: session.email,
      name: staff.name,
      businessName: tenant.name,
      super: false,
      // New features released to every business, plus any this business was given early (Platform Admin → New features).
      features: featuresFor(tenant.id),
      testing: testingFor(tenant.id),
      greets: greetingsAllowed() && withTenant(tenant.id, () => mayGreet(session)),
      tenantId: tenant.id,
      suspended: tenant.status === "suspended",
      managed: false,
      clientOff: clientOffOf(tenant),
      setUpFor: isHandedOverClient(tenant),
      clientId: tenant.tag.toUpperCase(),
      staff: {
        role,
        roleName: staffRoleName(role),
        // What their role may do (Settings → Roles), so the menu shows only that.
        perms: withTenant(tenant.id, () => staffPerms(staff)),
        allSites: scope.all,
        sites: scope.all ? [] : [...scope.sites],
        routers: scope.all ? [] : [...scope.routers],
      },
    });
  }
  // An installer inside a client's business is checked by their own account id (see auth.ts).
  const account =
    session.ins
      ? listAccounts().find((a) => a.id === session.sub && a.role === "installer")
      : session.role === "admin"
        ? findAccountByLogin(session.email)
        : undefined;
  if (session.ins && !account) return NextResponse.json({ authenticated: false }, { status: 401 });
  // The account must still exist (a deleted business cannot keep using an old cookie).
  if (session.role === "admin" && !account) return NextResponse.json({ authenticated: false }, { status: 401 });
  const isSuper = !!session.sup && account?.role === "superadmin";
  // Inside one of their own client sites a super admin is the installer there, not "viewing as".
  const viewingId = isSuper && session.via !== "installer" ? viewTenantFromRequest(request) : null;
  const viewing = viewingId ? getTenant(viewingId) : null;
  const tenant = session.tid ? getTenant(session.tid) : null;
  return NextResponse.json({
    authenticated: true,
    role: session.role,
    id: session.sub,
    email: session.email,
    name: account?.name,
    businessName: tenant?.name ?? account?.businessName,
    super: isSuper,
    // Inside a business they opened, the super admin sees what its owner sees.
    features: featuresFor(viewing?.id ?? session.tid),
    testing: testingFor(viewing?.id ?? session.tid, session),
    greets: greetingsAllowed() && mayGreet(session),
    tenantId: session.tid ?? null,
    suspended: tenant?.status === "suspended",
    // A business set up for its owner by someone else: no Client Sites or Configuration for the owner.
    managed: session.role === "admin" && !session.via && !isSuper && isHandedOverClient(tenant),
    // The super admin looks after this client's online payments.
    payOff: session.role === "admin" && !session.via && !isSuper && payOffFor(session.tid),
    // Where the money goes waits for the code sent to their phone.
    moneyLocked: session.role === "admin" && !session.via && !isSuper && moneyLocked(session.tid),
    // Their installer still knows the password.
    defaultLogin: onDefaultLogin(session) ? { email: account?.email ?? "", phone: account?.phone ?? "" } : null,
    // An approved installer (or the super admin): Client Sites is theirs to use.
    installs: session.role === "admin" && !session.via && mayInstall(session.sub),
    // What the person who set it up kept back.
    clientOff: !session.via && !isSuper ? clientOffOf(tenant) : [],
    // The installer (or the owner) ended it: HotspotPro looks after the routers.
    installerEnded: session.role === "admin" && !session.via && !isSuper && isHandedOverClient(tenant) && !installerOf(tenant),
    // What the owner reads out to HotspotPro, who finds the business with it.
    clientId: tenant?.tag.toUpperCase() ?? null,
    managedBy:
      session.role === "admin" && !session.via && !isSuper && isHandedOverClient(tenant)
        ? listAccounts().find((a) => a.id === installerOf(tenant))?.name || null
        : null,
    viewing: viewing ? { id: viewing.id, name: viewing.name, status: viewing.status } : null,
    // Installer accounts: their portal, and (when inside a client's business) how much they may do there.
    installer:
      session.ins || session.via === "installer"
        ? { id: session.sub, name: account?.name ?? "", home: session.ins ? `/installer-portal/${encodeURIComponent(session.sub)}` : "/dashboards" }
        : undefined,
    installerView:
      session.via === "installer" && tenant
        ? { tenantId: tenant.id, name: tenant.name, mode: session.ro ? "view" : "edit", setup: tenant.handover === "setup" }
        : null,
  });
}
