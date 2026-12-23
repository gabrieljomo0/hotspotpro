import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { allCourses, clean, createCourse, deleteCourse, moveCourse, updateCourse, type CourseInput } from "@/server/courses";
import { cleanLessons } from "@/server/learning";

// Super admin → Courses. GET: every course, in the order shown on the Learn page.
// POST { action: "create", ...fields } | { action: "update", id, ...fields } | { action: "toggle", id, published }
//    | { action: "move", id, direction: "up" | "down" } | { action: "delete", id } | { action: "lessons", id, lessons: [...] }

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ courses: allCourses() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as CourseInput & { action?: string; id?: string; direction?: string };
  const id = typeof body.id === "string" ? body.id : "";
  const by = guard.email ?? "super admin";
  const gone = () => NextResponse.json({ message: "That course no longer exists." }, { status: 404 });

  if (body.action === "create" || body.action === "update") {
    const fields = clean(body);
    if ("error" in fields) return NextResponse.json({ message: fields.error }, { status: 400 });
    if (body.action === "create") {
      const made = createCourse(fields, by);
      addAudit({ type: "course", text: `Added course "${made.title}"`, actor: guard.email });
      return NextResponse.json({ course: made });
    }
    // Editing never publishes a hidden course by itself.
    const before = allCourses().find((c) => c.id === id);
    const saved = updateCourse(id, { ...fields, published: typeof body.published === "boolean" ? body.published : before?.published !== false });
    if (!saved) return gone();
    addAudit({ type: "course", text: `Edited course "${saved.title}"`, actor: guard.email });
    return NextResponse.json({ course: saved });
  }
  if (body.action === "toggle") {
    const saved = updateCourse(id, { published: body.published === true });
    if (!saved) return gone();
    addAudit({ type: "course", text: `${saved.published ? "Published" : "Hid"} course "${saved.title}"`, actor: guard.email });
    return NextResponse.json({ course: saved });
  }
  if (body.action === "lessons") {
    const lessons = cleanLessons((body as { lessons?: unknown }).lessons);
    if ("error" in lessons) return NextResponse.json({ message: lessons.error }, { status: 400 });
    const saved = updateCourse(id, { lessons });
    if (!saved) return gone();
    addAudit({ type: "course", text: `Saved ${lessons.length} lesson(s) for "${saved.title}"`, actor: guard.email });
    return NextResponse.json({ course: saved });
  }
  if (body.action === "move") {
    if (!moveCourse(id, body.direction === "up" ? "up" : "down")) return gone();
    return NextResponse.json({ ok: true });
  }
  if (body.action === "delete") {
    if (!deleteCourse(id)) return gone();
    addAudit({ type: "course", text: "Deleted a course", actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
