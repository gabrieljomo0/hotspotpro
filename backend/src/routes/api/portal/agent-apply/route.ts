import { NextResponse } from "next/server";
import { said, tellOwner } from "@/server/ownerTexts";
import { clientIp, limited } from "@/server/limit";
import { randomBytes } from "node:crypto";
import { hashPasswordAsync } from "@/server/auth";
import { sendSms } from "@/server/sms";
import { addAudit, currentTenantId, getState, phoneTail, setState } from "@/server/store";

// Public (captive portal): someone applies to become a reseller/agent for this network.
// Saved into the business that owns the router token — not into the visitor's browser.

/** One more than the highest code in use, so a code is never given twice after an agent is deleted. */
function nextAgentCode(agents: { agentCode?: string }[]): string {
  const top = agents.reduce((n, a) => Math.max(n, Number(/^AGT-(\d+)$/.exec(String(a?.agentCode ?? ""))?.[1]) || 0), agents.length);
  return `AGT-${String(top + 1).padStart(4, "0")}`;
}

type AgentRow = {
  id: string;
  agentCode: string;
  name: string;
  email: string;
  username: string;
  role: string;
  status: string;
  isDefault: boolean;
  createdAt: string;
  routerIp: string | null;
  assignedAdminId: null;
  lastLogin: string;
  walletBalance: number;
  pendingCommission: number;
  earnedCommission: number;
  commissionRatePercent: number;
  appliedViaPortal: boolean;
  phone: string | null;
  whatsapp: string | null;
  location: string | null;
  password: string | null;
  idFrontFileName: string | null;
  idBackFileName: string | null;
  faceCaptureFileName: string | null;
  [key: string]: unknown;
};

function clean(value: unknown, max = 200) {
  return String(value ?? "").trim().slice(0, max);
}

/** Applications nobody has looked at yet. More than this is somebody playing with the form. */
const MAX_WAITING = 60;
const waitingFull = (agents: AgentRow[]) => agents.filter((a) => a?.appliedViaPortal && (a.status === "Pending" || a.status === "Incomplete")).length >= MAX_WAITING;
const FULL = "This network has many applications waiting already. Try again later, or speak to the owner.";
const photo = (v: unknown) => (typeof v === "string" && v.length <= 900_000 && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : undefined);

function normalizeUsername(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32);
}

/** Where people open the website (the link in the SMS points here). */
function siteUrl(request: Request) {
  const configured = (process.env.HOTSPOTPRO_SITE_URL || process.env.HOTSPOTPRO_PORTAL_URL || "").replace(/\/+$/, "");
  if (configured) return configured.replace(/\/portal.*$/, "");
  return (request.headers.get("origin") || "http://localhost:3000").replace(/\/+$/, "");
}

/**
 * Step 1: full name and phone (email optional). The applicant is saved as "Incomplete" with a private
 * link, sent by SMS, to finish the rest (username, password, location, ID) — then it goes for approval.
 */
async function startApplication(request: Request, body: Record<string, unknown>) {
  const name = clean(body.name || body.fullName, 80);
  const phone = clean(body.phone, 40).replace(/[^0-9+]/g, "");
  const email = clean(body.email, 120).toLowerCase();
  const routerIp = clean(body.routerIp, 64) || null;
  if (name.length < 2) return NextResponse.json({ message: "Enter your full name." }, { status: 400 });
  if (phone.replace(/[^0-9]/g, "").length < 9) return NextResponse.json({ message: "Enter your phone number." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ message: "That email does not look right. Leave it empty if you have none." }, { status: 400 });

  const agents = Array.isArray(getState("agents")?.value) ? (getState("agents")!.value as AgentRow[]) : [];
  const tail = phoneTail(phone);
  const existing = agents.find((a) => phoneTail(String(a.phone ?? "")) === tail);
  if (existing && existing.status !== "Incomplete") {
    return NextResponse.json({ message: "An agent with this phone number already exists. Sign in, or ask the owner." }, { status: 409 });
  }
  if (email && agents.some((a) => a.email?.toLowerCase() === email && a.id !== existing?.id)) {
    return NextResponse.json({ message: "An agent with that email already exists." }, { status: 409 });
  }

  if (!existing && waitingFull(agents)) return NextResponse.json({ message: FULL }, { status: 429 });

  const token = randomBytes(18).toString("base64url");
  const expires = Date.now() + 7 * 86400000;
  const id = existing?.id ?? `agent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const agent: AgentRow = {
    ...(existing ?? {
      id,
      agentCode: nextAgentCode(agents),
      username: "",
      role: "Field Agent",
      isDefault: false,
      createdAt: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      assignedAdminId: null,
      lastLogin: "Never",
      walletBalance: 0,
      pendingCommission: 0,
      earnedCommission: 0,
      commissionRatePercent: 5,
      appliedViaPortal: true,
      whatsapp: null,
      location: null,
      password: null,
      idFrontFileName: null,
      idBackFileName: null,
      faceCaptureFileName: null,
      profileVerified: false,
      hasChangedDefaultPassword: false,
      requiresWalletFunding: true,
      riskFlag: false,
      permissions: {},
    }),
    name,
    email,
    phone,
    routerIp,
    status: "Incomplete",
    applicationToken: token,
    applicationExpiresMs: expires,
  } as AgentRow;
  setState("agents", existing ? agents.map((a) => (a.id === existing.id ? agent : a)) : [agent, ...agents], "portal");

  const business = ((getState("branding")?.value ?? {}) as { businessName?: string }).businessName || "our WiFi";
  const link = `${siteUrl(request)}/agent-apply/${token}`;
  const sms = await sendSms(phone, `Hi ${name.split(" ")[0]}, thanks for applying to be an agent for ${business}. Finish your application here: ${link}`);
  addAudit({ type: "agent-application", text: `${name} started an agent application (${phone})`, tenantId: currentTenantId(), actor: "portal" });
  // When the SMS went out, the link only goes to that phone (proves the number is theirs).
  // If SMS is not set up, show it here so the applicant can still finish.
  return NextResponse.json({ ok: true, link: sms.ok ? undefined : link, smsSent: sms.ok });
}

export async function POST(request: Request) {
  if (limited(`agent-apply|${clientIp(request)}`, 5, 60_000)) {
    return NextResponse.json({ message: "Too many attempts. Wait a minute and try again." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.step === "start") return startApplication(request, body);
  const name = clean(body.name || body.fullName, 80);
  const email = clean(body.email, 120).toLowerCase();
  const phone = clean(body.phone, 40);
  const whatsapp = clean(body.whatsapp, 40);
  const location = clean(body.location, 120);
  const password = clean(body.password, 64);
  const username = normalizeUsername(clean(body.username, 40));
  const routerIp = clean(body.routerIp, 64) || null;
  if (!name || name.length < 2) return NextResponse.json({ message: "Enter your full name." }, { status: 400 });
  if (!email.includes("@") || !email.includes(".")) return NextResponse.json({ message: "Enter a valid email." }, { status: 400 });
  if (password.length < 6) return NextResponse.json({ message: "Password must be at least 6 characters." }, { status: 400 });
  if (!username || username.length < 3) return NextResponse.json({ message: "Choose a username (letters and numbers)." }, { status: 400 });

  // Never kept as it was typed. Made first: nothing may change between reading the list and saving it.
  const passwordHash = await hashPasswordAsync(password);
  const agents = (Array.isArray(getState("agents")?.value) ? getState("agents")!.value as AgentRow[] : []);
  if (waitingFull(agents)) return NextResponse.json({ message: FULL }, { status: 429 });
  if (agents.some((a) => a.email?.toLowerCase() === email)) {
    return NextResponse.json({ message: "An agent with that email already exists." }, { status: 409 });
  }
  if (agents.some((a) => (a.username || "").toLowerCase() === username)) {
    return NextResponse.json({ message: "That username is taken. Choose another." }, { status: 409 });
  }

  const id = `agent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const agent: AgentRow = {
    id,
    agentCode: nextAgentCode(agents),
    name,
    email,
    username,
    role: "Field Agent",
    status: "Pending",
    isDefault: false,
    createdAt: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    routerIp,
    assignedAdminId: null,
    lastLogin: "Never",
    walletBalance: 0,
    pendingCommission: 0,
    earnedCommission: 0,
    commissionRatePercent: 5,
    appliedViaPortal: true,
    phone: phone || null,
    whatsapp: whatsapp || null,
    location: location || null,
    password: passwordHash,
    idFrontFileName: clean(body.idFrontFileName, 120) || null,
    idBackFileName: clean(body.idBackFileName, 120) || null,
    faceCaptureFileName: clean(body.faceCaptureFileName, 120) || null,
    profileVerified: false,
    hasChangedDefaultPassword: false,
    requiresWalletFunding: true,
    riskFlag: false,
    permissions: {},
  };
  setState("agents", [agent, ...agents], "portal");

  const requests = Array.isArray(getState("approvalRequests")?.value) ? (getState("approvalRequests")!.value as Record<string, unknown>[]) : [];
  setState("approvalRequests", [
    {
      id: `appr-${Date.now()}`,
      type: "New Agent",
      agentId: id,
      agentName: name,
      summary: `New agent "${name}" (Field Agent) applied from the captive portal.`,
      status: "Pending",
      createdAt: new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      decidedAt: null,
      decidedBy: null,
      reason: null,
    },
    ...requests,
  ].slice(0, 200), "portal");

  const files: Record<string, { idFront?: string; idBack?: string; face?: string }> =
    (getState("applicationFiles")?.value as Record<string, { idFront?: string; idBack?: string; face?: string }>) || {};
  const idFront = photo(body.idFrontImage);
  const idBack = photo(body.idBackImage);
  const face = photo(body.faceCaptureImage);
  if (idFront || idBack || face) {
    files[id] = { idFront, idBack, face };
    setState("applicationFiles", files, "portal");
  }

  addAudit({
    type: "agent-apply",
    text: `${name} applied to be an agent from the WiFi login page.`,
    tenantId: currentTenantId(),
    actor: email,
  });

  tellOwner("agentApplied", `HotspotPro: ${said(name)} wants to be your agent. Open Agents on your dashboard to approve or refuse.`);
  return NextResponse.json({ ok: true, agentId: id, status: "Pending" });
}
