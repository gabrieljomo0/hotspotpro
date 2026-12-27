import { backToShare, EXTRAS, giveExtra, pricing, setFreeAccess, takeExtra } from "@/server/pricing";
import { NextResponse } from "next/server";
import { forgetSiteUsage } from "@/server/siteUsage";
import { forgetSignals } from "@/server/wifiSignal";
import { isDenied, requireSuper } from "@/server/superGuard";
import { agentsOf, businessPicture, paymentsOf, routersOf, salesDaysOf, sliceInfo, smsOf, tenantSummary } from "@/server/superStats";
import { addAudit, deleteTenant, getTenant, listAccounts, listAudit, updateTenant } from "@/server/store";

type Ctx = { params: Promise<{ id: string }> };

/** A super admin's own business is never suspended or deleted from here. */
const isSuperAdmins = (id: string) => listAccounts().some((a) => a.role === "superadmin" && (a.tenantId === id || a.id === getTenant(id)?.ownerAccountId));

// Super admin: one business in full (owner, accounts, routers, payments, SMS, activity, saved data).
export async function GET(request: Request, { params }: Ctx) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  return NextResponse.json({
    tenant: tenantSummary(tenant),
    accounts: listAccounts()
      .filter((a) => a.tenantId === id)
      .map((a) => ({ id: a.id, email: a.email, name: a.name ?? "", role: a.role, createdAt: a.createdAt, lastLoginAt: a.lastLoginAt ?? null })),
    routers: routersOf(id),
    agents: agentsOf(id),
    // Enough history for the period picker on the Money and Activity tabs.
    payments: paymentsOf(id, 500),
    salesDays: salesDaysOf(id),
    sms: smsOf(id, 30),
    activity: listAudit(300, id),
    data: sliceInfo(id),
    ...businessPicture(id),
  });
}

// Suspend / reactivate, rename, or write a private note: { status?, reason?, name?, notes? }
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { status?: string; reason?: string; name?: string; notes?: string; plan?: string; poweredBy?: { show?: boolean; name?: string } | null; billPlan?: string; extra?: { key?: string; on?: boolean }; freeAccess?: boolean; testing?: boolean };
  const reason = String(body.reason ?? "").trim().slice(0, 300);

  if ((body.status === "suspended" || body.status === "active") && body.status !== tenant.status) {
    if (body.status === "suspended" && isSuperAdmins(id)) {
      return NextResponse.json({ message: "You cannot suspend your own business." }, { status: 400 });
    }
    updateTenant(id, {
      status: body.status,
      suspendedAt: body.status === "suspended" ? new Date().toISOString() : undefined,
      suspendedReason: body.status === "suspended" ? reason || undefined : undefined,
    });
    addAudit({
      type: body.status === "suspended" ? "suspended" : "reactivated",
      text: `${guard.email} ${body.status === "suspended" ? "suspended" : "reactivated"} "${tenant.name}"${reason ? `: ${reason}` : ""}`,
      tenantId: id,
      actor: guard.email,
    });
  }
  const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  if (name && name !== tenant.name) {
    updateTenant(id, { name });
    addAudit({ type: "settings", text: `${guard.email} renamed "${tenant.name}" to "${name}"`, tenantId: id, actor: guard.email });
  }
  if (typeof body.notes === "string") updateTenant(id, { notes: body.notes.slice(0, 4000) });
  if (body.poweredBy !== undefined) {
    const next = body.poweredBy === null ? null : { show: body.poweredBy.show !== false, name: String(body.poweredBy.name ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 60) };
    updateTenant(id, { poweredByOverride: next });
    addAudit({
      type: "branding",
      text: next === null
        ? `${guard.email} let "${tenant.name}" use its own "Powered by" setting again`
        : `${guard.email} set "${tenant.name}" portals to ${next.show ? "show “Powered by Great PJ Enterprise”" : next.name ? `“Powered by ${next.name}”` : "no Powered by line"}`,
      tenantId: id,
      actor: guard.email,
    });
  }
  if (body.billPlan === "flat" || body.billPlan === "percent") {
    const p = pricing();
    if (body.billPlan === "flat" ? !p.flatOn : !p.percentOn) return NextResponse.json({ message: "That way to pay is switched off under Receive payments." }, { status: 400 });
    if (body.billPlan === "percent") backToShare(id);
    else updateTenant(id, { billPlan: "flat" });
    addAudit({ type: "plan", text: `${guard.email} moved "${tenant.name}" to the ${body.billPlan === "flat" ? "flat fee" : "share of sales"}`, tenantId: id, actor: guard.email });
  }
  if (typeof body.freeAccess === "boolean" && body.freeAccess !== !!tenant.freeAccess) {
    setFreeAccess(id, body.freeAccess, guard.email);
    addAudit({ type: "access", text: `${guard.email} ${body.freeAccess ? `gave "${tenant.name}" free access: no subscription to pay` : `ended free access for "${tenant.name}": it pays the subscription again`}`, tenantId: id, actor: guard.email });
  }
  if (typeof body.testing === "boolean" && body.testing !== !!tenant.testing) {
    updateTenant(id, { testing: body.testing ? { at: new Date().toISOString(), by: guard.email } : null });
    addAudit({ type: "feature", text: `${guard.email} ${body.testing ? `made "${tenant.name}" a testing account: it sees features that are not released yet` : `made "${tenant.name}" an ordinary account again`}`, tenantId: id, actor: guard.email });
  }
  const extra = EXTRAS.find((e) => e.key === body.extra?.key);
  if (extra) {
    if (body.extra!.on) giveExtra(id, extra.key, 0);
    else takeExtra(id, extra.key);
    addAudit({ type: "plan", text: `${guard.email} ${body.extra!.on ? "gave" : "took"} "${tenant.name}" ${body.extra!.on ? "" : "back "}${extra.label}`, tenantId: id, actor: guard.email });
  }
  if (body.plan === "Pro" || body.plan === "Standard") {
    updateTenant(id, { plan: body.plan });
    addAudit({ type: "plan", text: `${guard.email} set "${tenant.name}" to the ${body.plan} plan`, tenantId: id, actor: guard.email });
  }
  return NextResponse.json({ tenant: tenantSummary(getTenant(id)!) });
}

// Permanently delete a business and ALL its data. The body must repeat the business name: { confirm }.
export async function DELETE(request: Request, { params }: Ctx) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  if (isSuperAdmins(id)) {
    return NextResponse.json({ message: "You cannot delete your own business." }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as { confirm?: string };
  if ((body.confirm ?? "").trim() !== tenant.name) {
    return NextResponse.json({ message: "Type the business name exactly to confirm." }, { status: 400 });
  }
  deleteTenant(id);
  await forgetSiteUsage(id).catch((error) => console.error("[delete] sites visited:", error));
  await forgetSignals(id).catch((error) => console.error("[delete] wifi signal:", error));
  addAudit({ type: "deleted", text: `${guard.email} deleted "${tenant.name}" and all of its data`, tenantId: null, actor: guard.email });
  return NextResponse.json({ success: true });
}
