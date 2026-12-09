import { NextResponse } from "next/server";
import { learnerCookie } from "@/server/auth";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(learnerCookie("", 0));
  return response;
}
