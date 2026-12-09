import { NextResponse } from "next/server";
import { publishedCourses } from "@/server/courses";

// Public: the courses on the Learn page. Nothing private is in them, so no sign-in is needed.
export async function GET() {
  return NextResponse.json({ courses: publishedCourses() }, { headers: { "cache-control": "no-store" } });
}
