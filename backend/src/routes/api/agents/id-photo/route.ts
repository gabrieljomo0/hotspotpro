import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { clientIp, limited } from "@/server/limit";
import { getState, setState } from "@/server/store";

type Row = Record<string, unknown> & { id?: string };
const KINDS = { idFront: "idFrontFileName", idBack: "idBackFileName", face: "faceCaptureFileName" } as const;
const MAX = 900_000;

// POST /api/agents/id-photo  { kind: "idFront" | "idBack" | "face", image, agentId? }
// An agent's own ID card or selfie from their profile page, kept where the owner looks at applications.
// Agents save their own only; the owner may add one while looking at an agent's dashboard.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.ro || session.st || (session.role !== "agent" && session.role !== "admin")) {
    return NextResponse.json({ message: "Sign in again." }, { status: 401 });
  }
  if (limited(`idphoto|${session.sub}|${clientIp(request)}`, 20, 60_000)) return NextResponse.json({ message: "Too many photos. Wait a minute." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { kind?: string; image?: unknown; agentId?: string };
  const kind = body.kind as keyof typeof KINDS;
  if (!Object.hasOwn(KINDS, String(body.kind))) return NextResponse.json({ message: "Choose which photo this is." }, { status: 400 });
  if (typeof body.image !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.image)) {
    return NextResponse.json({ message: "That file is not a photo." }, { status: 400 });
  }
  if (body.image.length > MAX) return NextResponse.json({ message: "That photo is too large. Take a smaller one." }, { status: 413 });
  const agentId = session.role === "agent" ? session.sub : String(body.agentId ?? "");
  const agents = (Array.isArray(getState("agents")?.value) ? getState("agents")!.value : []) as Row[];
  const agent = agents.find((a) => a?.id === agentId);
  if (!agent) return NextResponse.json({ message: "That agent no longer exists." }, { status: 404 });
  if (session.role === "agent" && (agent.permissions as Record<string, string> | undefined)?.["settings.editProfile"] !== "Allowed") {
    return NextResponse.json({ message: "Your admin has not allowed you to change your profile." }, { status: 403 });
  }
  const files = (getState("applicationFiles")?.value as Record<string, Record<string, string>> | undefined) ?? {};
  setState("applicationFiles", { ...files, [agentId]: { ...files[agentId], [kind]: body.image } }, `${session.role}:${session.sub}`);
  const fileName = `${kind === "face" ? "selfie" : kind === "idFront" ? "id-front" : "id-back"}.jpg`;
  setState("agents", agents.map((a) => (a?.id === agentId ? { ...a, [KINDS[kind]]: fileName } : a)), `${session.role}:${session.sub}`);
  return NextResponse.json({ fileName });
}
