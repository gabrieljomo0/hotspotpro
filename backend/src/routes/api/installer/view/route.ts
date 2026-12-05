import { NextResponse } from "next/server";
import { isResponse, requireInstaller, viewCookie } from "@/server/installers";

// Leave a client's dashboard and go back to the installer portal.
export async function DELETE(request: Request) {
  const session = requireInstaller(request);
  if (isResponse(session)) return session;
  const response = NextResponse.json({ success: true, redirect: `/installer-portal/${encodeURIComponent(session.sub)}` });
  response.cookies.set(viewCookie("", 0));
  return response;
}
