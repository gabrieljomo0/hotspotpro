import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { allCourses } from "@/server/courses";
import { activate, allEnrolments, allLearners, findLearner, learnerView, newLearnerPassword, removeEnrolment, setLearnerSuspended } from "@/server/learning";

// Super admin → Courses → Learners. GET: every learner with their courses.
// POST { action: "grant", learnerId, courseId } | { action: "remove", learnerId, courseId } | { action: "suspend", learnerId, suspended } | { action: "password", learnerId } (a new one, shown once)

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const courses = new Map(allCourses().map((c) => [c.id, c]));
  const enrolments = allEnrolments();
  const learners = allLearners()
    .map((l) => ({
      ...learnerView(l),
      createdAt: l.createdAt,
      lastSeenAt: l.lastSeenAt ?? null,
      suspended: !!l.suspended,
      courses: enrolments
        .filter((e) => e.learnerId === l.id && courses.has(e.courseId))
        .map((e) => {
          const c = courses.get(e.courseId)!;
          return { courseId: e.courseId, title: c.title, status: e.status, via: e.via ?? null, amount: e.amount ?? null, done: (e.done ?? []).length, lessons: c.lessons?.length ?? 0 };
        }),
    }))
    .reverse();
  return NextResponse.json({ learners });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; learnerId?: string; courseId?: string; suspended?: boolean };
  const learner = findLearner(typeof body.learnerId === "string" ? body.learnerId : null);
  if (!learner) return NextResponse.json({ message: "That learner no longer exists." }, { status: 404 });
  const course = allCourses().find((c) => c.id === body.courseId);

  if (body.action === "grant") {
    if (!course) return NextResponse.json({ message: "Choose a course." }, { status: 400 });
    activate(learner.id, course.id, "admin");
    addAudit({ type: "learner", text: `Gave ${learner.name} access to "${course.title}"`, actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "remove") {
    if (!course || !removeEnrolment(learner.id, course.id)) return NextResponse.json({ message: "Not on that course." }, { status: 404 });
    addAudit({ type: "learner", text: `Removed ${learner.name} from "${course.title}"`, actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "suspend") {
    setLearnerSuspended(learner.id, body.suspended === true);
    addAudit({ type: "learner", text: `${body.suspended ? "Switched off" : "Switched on"} learner ${learner.name}`, actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "password") {
    const password = newLearnerPassword(learner.id);
    addAudit({ type: "learner", text: `Made a new password for learner ${learner.name}`, actor: guard.email });
    return NextResponse.json({ password }, { headers: { "cache-control": "no-store" } });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
