import { NextResponse } from "next/server";
import { portalDeactivated } from "@/server/accessGate";
import { phoneModel } from "@/server/agentSignIns";
import { noteNames } from "@/server/wifiSignal";
import { isLoginGateway, noteGatewayLogin } from "@/server/cloudGateway";
import { atLimit, clientIp, crowdLimited, limited } from "@/server/limit";
import { ensureOneLocalUser, queuePortalPush } from "@/server/localUsers";
import {
  deviceRule,
  findPackageByName,
  findVoucher,
  normalizeMac,
  updateVoucher,
  HOLD_MESSAGE,
  voucherBytes,
  slowSpeed,
  voucherSeconds,
  voucherAllowedOnRouter,
  packageIsOff,
  PACKAGE_OFF_MESSAGE,
  voucherLimitBy,
  voucherUsesCalendar,
} from "@/server/packages";
import { portalDesign } from "@/server/hotspotPages";
import { createLoginTicket } from "@/server/portalLogin";
import { holderOf, isPhoneOf, joinVouchers, canJoin, runningOn } from "@/server/voucherJoin";
import { leftWords, voucherLeft } from "@/server/runningOut";
import { onlineCodes } from "@/server/letIn";
import { canMove, moveCodeFor, moveOpen, moveTo, oneHolder, openMove, proveOwner, stillHere, voucherMoveOn } from "@/server/voucherMove";
import { SWAP_MOVED, swapRefusal, swapTakeOver } from "@/server/swap";
import { radiusCloudEnabled, usedBytes, usedSeconds } from "@/server/radius";
import { findRouterByToken, publicOrigin } from "@/server/provision";
import { getState, queueJob } from "@/server/store";

/** Origin the MikroTik can fetch (API host). Never the Vercel portal host. */
function routerFacingOrigin(request: Request) {
  const configured = (process.env.HOTSPOTPRO_PUBLIC_URL || "").replace(/\/+$/, "");
  if (configured) return configured;
  return publicOrigin(request);
}

const GOOGLE = "https://www.google.com/";

// Public: is this voucher good to use, and how much is left?
// Also push the voucher onto the router so MikroTik login can put the phone online.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string; mac?: string; phone?: string; proof?: string; current?: string };
  // Right codes from a full shop always go through; it is guessing (wrong codes) that is held back.
  const wrong = `vch-wrong|${clientIp(request)}`;
  if (atLimit(wrong, 60, 60_000) || crowdLimited("vch", request, body.mac, 20, 1200)) {
    return NextResponse.json({ valid: false, code: "rate_limited", message: "Too many attempts. Wait a minute." }, { status: 429 });
  }
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  const routerIp = router?.ip || null;

  if (portalDeactivated(routerIp)) {
    return NextResponse.json({ valid: false, code: "deactivated", message: "This Wi-Fi network has been deactivated. Please contact the network administrator to restore service." }, { status: 403 });
  }

  let v = body.username ? findVoucher(body.username) : null;
  const passwordOk = !!v && (
    v.password
      ? v.password === body.password || (v.code.length > 4 && body.password === v.code) // 4 characters alone could be guessed
      : !body.password || body.password === v.code || body.password === body.username
  );
  if (!v || !passwordOk) {
    limited(wrong, 60, 60_000);
    return NextResponse.json(
      { valid: false, code: "invalid", message: "That voucher code or password isn't right." },
      { status: 401 },
    );
  }

  // Added to the voucher that was already on this phone: either code signs the phone in with that one.
  const added = (code: "added" | "running", into: string) => NextResponse.json({ valid: true, code, into, message: "Added to what you had." });
  const phone = normalizeMac(body.mac);
  if (v.addedTo) {
    const holder = holderOf(v);
    if (!holder || !isPhoneOf(holder, phone)) return NextResponse.json({ valid: false, code: "used", message: "This voucher was already used: it was added to the one before it. Log in with that one." }, { status: 403 });
    if (onlineCodes().has(holder.code.toLowerCase())) return added("running", holder.packageName);
    v = holder;
  }

  if (!voucherAllowedOnRouter(v.batchId, v.packageName, routerIp)) {
    return NextResponse.json(
      {
        valid: false,
        code: "wrong_router",
        message: "This voucher belongs to a different WiFi / router. Connect to the correct network and try again.",
      },
      { status: 403 },
    );
  }

  if (v.hold) {
    return NextResponse.json({ valid: false, code: v.hold, message: HOLD_MESSAGE[v.hold] }, { status: 403 });
  }

  const pkg = findPackageByName(v.packageName);
  // The package was deleted on the site (without keeping its customers): the voucher no longer works.
  if (!pkg) {
    return NextResponse.json(
      { valid: false, code: "package_removed", message: "This voucher is no longer valid: its package was removed. Please buy a new package." },
      { status: 403 },
    );
  }
  if (packageIsOff(pkg)) return NextResponse.json({ valid: false, code: "package_off", message: PACKAGE_OFF_MESSAGE }, { status: 403 });
  const now = Date.now();
  const limitBy = voucherLimitBy(v);
  const calendar = voucherUsesCalendar(v);

  if (v.status === "Expired" || (calendar && v.expiresAtMs && v.expiresAtMs <= now)) {
    return NextResponse.json(
      { valid: false, code: "expired", message: "This voucher has expired." },
      { status: 403 },
    );
  }

  const cap = limitBy === "days" ? null : voucherBytes(v, pkg);
  const used = Math.max(usedBytes(v.code), v.bytesUsed ?? 0);
  if (cap !== null && used >= cap && !slowSpeed(v, pkg)) {
    return NextResponse.json(
      { valid: false, code: "used", message: "This voucher has already been used. Its data is finished." },
      { status: 403 },
    );
  }

  const seconds = calendar && v.expiresAtMs
    ? Math.max(0, Math.floor((v.expiresAtMs - now) / 1000))
    : Math.max(0, voucherSeconds(v, pkg) - (limitBy === "data" ? 0 : usedSeconds(v)));
  if (v.activatedAtMs && calendar && seconds <= 0) {
    return NextResponse.json(
      { valid: false, code: "expired", message: "This voucher has expired." },
      { status: 403 },
    );
  }

  // Used with nothing left (time-based packages that already ran out).
  if (v.status === "Used" && !calendar && limitBy !== "data" && seconds <= 0 && v.activatedAtMs) {
    return NextResponse.json(
      { valid: false, code: "used", message: "This voucher has already been used." },
      { status: 403 },
    );
  }

  // "Phone collection on voucher activation". Not for online buyers (they typed it to pay) or free trials.
  const ask = portalDesign(token || null, routerIp).askPhone;
  const askNow = ask !== "off" && !v.redeemerPhone && v.saleType !== "Online" && v.saleType !== "Free Trial";
  const givenPhone = askNow && typeof body.phone === "string" ? body.phone.replace(/[^0-9+]/g, "").slice(0, 16) : "";
  if (askNow && (givenPhone ? givenPhone.replace(/\D/g, "").length < 9 : ask === "required")) {
    return NextResponse.json({ valid: false, code: "phone_needed", message: "Enter your phone number, like 0244123456, to use this voucher." }, { status: 400 });
  }

  // The voucher before it is still running on this phone: this one goes on top of it.
  let total: ReturnType<typeof voucherLeft> | null = null;
  if (!v.activatedAtMs && !normalizeMac(v.boundMac)) {
    const current = runningOn({ mac: phone, code: typeof body.current === "string" ? body.current.trim().slice(0, 64) : "" }, routerIp, v.code, now);
    if (current && canJoin(v, current.v)) {
      // Online: the router is told. Not signed in just now: it signs in below, with the voucher that has the total.
      const online = current.online || !isPhoneOf(current.v, phone);
      if (joinVouchers(v, current.v, { mac: phone, routerIp, online, phone: givenPhone || undefined }, now)) {
        if (online) return added("added", current.v.packageName);
        v = findVoucher(current.v.code) ?? current.v;
        total = voucherLeft(v, findPackageByName(v.packageName) ?? pkg, now);
      }
    } else if (current?.online) {
      // Another speed or kind: it cannot be added up, and the router takes no second sign-in now. It stays unused.
      const p = findPackageByName(current.v.packageName)!, left = voucherLeft(current.v, p, now);
      return NextResponse.json({ valid: false, code: "still_running", message: `You still have ${leftWords(left, left.secondsLeft === null ? "data" : "time")} on ${current.v.packageName}. This voucher is another kind of package, so it cannot be added to it. It is not used yet: enter it when the first one finishes.` }, { status: 409 });
    }
  }

  const requestMac = normalizeMac(body.mac);
  const bound = normalizeMac(v.boundMac);
  const swap = deviceRule(pkg, (v as { devices?: number }).devices).mode === "switch";
  if (swap) {
    // Swap: one device at a time. It moves to this phone only when the phone that has it is offline.
    const refusal = swapRefusal(v, requestMac, now);
    if (refusal) {
      return NextResponse.json({ valid: false, code: refusal === SWAP_MOVED ? "moved" : "in_use", message: refusal }, { status: 403 });
    }
    // The phone signing in now holds it (also the first phone, so a later one can be checked against it).
    if (requestMac) swapTakeOver(v, requestMac);
  } else if (bound && requestMac && bound !== requestMac && voucherMoveOn() && oneHolder(v)) {
    // Another phone: the customer's own when they logged out on the first one, or can prove it (voucherMove.ts).
    const proof = typeof body.proof === "string" ? body.proof.trim().slice(0, 24) : "";
    const refuse = (code: string, message: string) => NextResponse.json({ valid: false, code, message }, { status: 403 });
    if (!canMove(v)) return refuse("used", "This voucher has moved between phones too many times. Ask the shop to allow this phone.");
    if (!moveOpen(v, now)) {
      if (!proof) return refuse("other_phone", "This voucher is being used on another phone.");
      const answer = proveOwner(v, proof);
      if (answer === "wait") return refuse("other_phone", "Too many wrong tries. Wait an hour, or ask the shop to allow this phone.");
      if (answer === "no") return refuse("other_phone", "That does not match this voucher. Check the number and try again.");
      openMove(v, now);
    }
    moveTo(findVoucher(v.code) ?? v, requestMac, routerIp);
  } else if (bound && requestMac && bound !== requestMac) {
    return NextResponse.json(
      { valid: false, code: "used", message: "This voucher has already been used on another phone." },
      { status: 403 },
    );
  }

  if (!swap && bound && bound === requestMac) stillHere(v);
  if (givenPhone) updateVoucher(v.code, { redeemerPhone: givenPhone });

  // What the phone says it is, for the voucher's page.
  const model = phoneModel(request.headers.get("user-agent") ?? "");
  if (requestMac && model) noteNames([{ mac: requestMac, user: v.code, model }], now);

  let gatewayIp = "10.10.0.1";
  let syncQueued = false;
  let syncFresh = false;
  let jobId: string | null = null;
  let ticketId: string | null = null;
  const loginUsername = (v.code || "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || v.code;
  const loginPassword = v.password || v.code || loginUsername;
  // Cloud mode (real UDP RADIUS): vouchers stay in the database. Connect sends the phone straight to
  // the router's login, the router asks HotspotPro RADIUS, nothing is pushed or waited for.
  // Local mode: the voucher is pushed onto the router first, then the phone logs in there.
  // A Ruijie gateway always logs in through RADIUS (there is nothing to push onto it).
  const routerInfo = router as { loginMode?: string; vendor?: string } | null;
  // So does a Cloud Gateway (access points that run the login themselves, checked by HotspotPro RADIUS).
  const useRadius = radiusCloudEnabled() && (routerInfo?.loginMode === "cloud" || isLoginGateway(routerInfo));
  if (routerIp && isLoginGateway(routerInfo)) noteGatewayLogin(v.code, routerIp);
  const authMode = useRadius ? "radius" : "push";
  if (token) {
    const gateway = (router as { hotspotGatewayIp?: string } | null)?.hotspotGatewayIp?.trim();
    if (gateway && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(gateway)) gatewayIp = gateway;
  }
  if (token && !useRadius) {
    // One-time HTTP page on the gateway — phones leave HTTPS and auto-submit to MikroTik.
    const ticket = createLoginTicket(token, loginUsername, loginPassword);
    ticketId = ticket.id;
    const apiOrigin = routerFacingOrigin(request);
    try {
      const sync = getState("routerUserSync")?.value as Record<string, { codes?: string[] }> | undefined;
      const already = !!sync?.[token]?.codes?.includes(loginUsername);
      queuePortalPush(token, v.code);
      syncQueued = true;
      syncFresh = !already;
      // One job: create the hotspot user (password matches this ticket) + download hp-go.html.
      const script = ensureOneLocalUser(token, router?.ip || "", v.code, Date.now(), {
        password: loginPassword,
        origin: apiOrigin,
        ticketId: ticket.id,
      });
      if (script.length > 1) {
        const job = queueJob(token, script.join("\n") + "\n", "portal");
        jobId = job.id;
      }
    } catch {
      /* check-in may already have the user / page */
    }
  } else if (!token) {
    const routers = getState("routers")?.value;
    const first = Array.isArray(routers) ? (routers as { hotspotGatewayIp?: string }[])[0] : null;
    const gateway = first?.hotspotGatewayIp?.trim();
    if (gateway && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(gateway)) gatewayIp = gateway;
  }

  const hotspotLogin = `http://${gatewayIp}/login`;
  // This login's own page in the router's hotspot HTML folder (downloaded by the job / check-in).
  // The router's own login page, with the voucher after # (stays on the phone). Its script fills the
  // form and logs in. The hotspot does not serve extra pages from its folder (hp-go-*.html gave
  // "404 Not Found"), so the ticket page is only used to know the router has the voucher.
  const continueUrl = `${hotspotLogin}#hpu=${encodeURIComponent(loginUsername)}&hpp=${encodeURIComponent(loginPassword)}`;

  return NextResponse.json({
    valid: true,
    code: "ok",
    message: "Login successful! You are connected to the internet.",
    packageName: v.packageName,
    moveCode: moveCodeFor(findVoucher(v.code) ?? v, requestMac),
    secondsLeft: total ? total.secondsLeft : seconds,
    started: !!v.activatedAtMs,
    bytesLeft: total ? total.bytesLeft : cap === null ? null : cap - used,
    hotspotLogin,
    continueUrl,
    ticketId,
    loginUsername,
    loginPassword,
    redirect: GOOGLE,
    authMode,
    syncQueued,
    syncFresh,
    jobId,
    // Wait for check-in to push the user + download hp-go.html, then open that HTTP page.
    // Fresh vouchers need a full check-in cycle; already-synced codes are faster.
    // Always allow time for the router to download hp-go.html (login-ready), including RADIUS.
    // Cloud: nothing to wait for, the router asks RADIUS at login.
    waitMs: useRadius ? 0 : syncQueued ? (syncFresh ? 20000 : 8000) : ticketId ? 16000 : 2000,
  });
}
