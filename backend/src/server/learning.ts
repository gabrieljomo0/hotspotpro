// The Learn area: learner accounts, course places (enrolments), lesson progress and paying for
// courses on Paystack. Learners are kept apart from business accounts: they sign in with their own
// cookie and only ever see the learning dashboard (/learn/dashboard).

import crypto from "node:crypto";
import { hashPassword, hashPasswordAsync, verifyPasswordAsync } from "./auth";
import { billingCurrency, paystack, paystackEnabled } from "./billing";
import { allCourses } from "./courses";
import { promptCode, promptPhone, promptReady, promptState, REFERENCE, sendPrompt, standInEmail, type PromptOwner, type PromptState } from "./momoPrompt";
import { noteLanded, takePayment } from "./payAccounts";
import { myDialCode } from "./shopAlerts";
import { toInternational } from "./sms";
import {
  addAudit, platformSettings, setPlatformSettings,
  type CourseRecord, type EnrolmentRecord, type LearnerRecord, type LessonRecord,
} from "./store";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// ---- learners -----------------------------------------------------------------

export function allLearners(): LearnerRecord[] {
  return platformSettings().learners ?? [];
}
export function findLearner(id: string | null) {
  return id ? allLearners().find((l) => l.id === id) ?? null : null;
}
function saveLearner(next: LearnerRecord) {
  const list = allLearners();
  setPlatformSettings({ learners: list.some((l) => l.id === next.id) ? list.map((l) => (l.id === next.id ? next : l)) : [...list, next] });
}

/** A phone number the same way however it was typed: +233244123456. "" when it is not one. */
function phoneKey(v: unknown): string {
  const typed = text(v, 30);
  if (!/^\+?[0-9][0-9 ()-]{7,19}$/.test(typed)) return "";
  const phone = `+${toInternational(typed, myDialCode())}`;
  return /^\+[1-9]\d{8,14}$/.test(phone) ? phone : "";
}
/** The accounts with this email or phone number (older accounts could share a number). */
function byLogin(login: string) {
  const email = login.toLowerCase();
  if (email.includes("@")) return allLearners().filter((l) => l.email === email);
  const phone = phoneKey(login);
  return phone ? allLearners().filter((l) => l.phone && phoneKey(l.phone) === phone) : [];
}
const nameOf = (l: LearnerRecord) => l.email || l.phone || l.name;

/** Public fields only (never the password hash). */
export function learnerView(l: LearnerRecord) {
  return { id: l.id, name: l.name, email: l.email, phone: l.phone ?? "", language: l.language ?? "" };
}

/** Opens a learning account. `login` is a phone number or an email; one of the two is enough. */
export async function registerLearner(input: { name?: unknown; login?: unknown; email?: unknown; phone?: unknown; password?: unknown; language?: unknown }) {
  const name = text(input.name, 80);
  const login = text(input.login, 120);
  const email = (login.includes("@") ? login : text(input.email, 120)).toLowerCase();
  const typed = login && !login.includes("@") ? login : text(input.phone, 30);
  const phone = phoneKey(typed);
  const password = typeof input.password === "string" ? input.password : "";
  if (!name) return { error: "Enter your name." };
  if (!email && !typed) return { error: "Enter your phone number or your email." };
  if (email && !EMAIL.test(email)) return { error: "That email does not look right." };
  if (typed && !phone) return { error: "That phone number does not look right. Type it like 0244 123 456, or with + and the country code." };
  if (password.length < 8) return { error: "Choose a password of at least 8 characters." };
  const taken = () =>
    email && byLogin(email).length ? { error: "There is already a learning account with this email. Sign in instead." }
      : phone && byLogin(phone).length ? { error: "There is already a learning account with this phone number. Sign in instead." } : null;
  let no = taken();
  if (no) return no;
  const passwordHash = await hashPasswordAsync(password);
  no = taken(); // the button pressed twice
  if (no) return no;
  const learner: LearnerRecord = {
    id: `lr_${crypto.randomBytes(6).toString("hex")}`,
    name, email, phone: phone || undefined,
    language: text(input.language, 20) === "Twi" ? "Twi" : "English",
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  saveLearner(learner);
  addAudit({ type: "learner", text: `New learner signed up: ${name}`, actor: nameOf(learner) });
  return { learner };
}

export async function signInLearner(login: unknown, password: unknown) {
  let learner: LearnerRecord | undefined;
  if (typeof password === "string") for (const l of byLogin(text(login, 120))) if (!learner && (await verifyPasswordAsync(password, l.passwordHash))) learner = l;
  if (!learner) return { error: "Wrong phone number, email or password." };
  if (learner.suspended) return { error: "This learning account has been switched off. Contact support." };
  saveLearner({ ...learner, lastSeenAt: new Date().toISOString() });
  return { learner };
}

export function setLearnerSuspended(id: string, suspended: boolean) {
  const learner = findLearner(id);
  if (!learner) return null;
  const next = { ...learner, suspended };
  saveLearner(next);
  return next;
}

/** Super admin: a new password for a learner who forgot theirs, shown once to give to them. */
export function newLearnerPassword(id: string) {
  const learner = findLearner(id);
  if (!learner) return null;
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const password = Array.from(crypto.randomBytes(10), (b) => letters[b % letters.length]).join("");
  saveLearner({ ...learner, passwordHash: hashPassword(password) });
  return password;
}

// ---- enrolments -----------------------------------------------------------------

export function allEnrolments(): EnrolmentRecord[] {
  return platformSettings().enrolments ?? [];
}
function saveEnrolment(next: EnrolmentRecord) {
  const list = allEnrolments();
  setPlatformSettings({ enrolments: list.some((e) => e.id === next.id) ? list.map((e) => (e.id === next.id ? next : e)) : [...list, next] });
  return next;
}
function enrolmentOf(learnerId: string, courseId: string) {
  return allEnrolments().find((e) => e.learnerId === learnerId && e.courseId === courseId) ?? null;
}
function course(id: string): CourseRecord | null {
  return allCourses().find((c) => c.id === id) ?? null;
}

/** Give a learner access to a course (free course, a confirmed payment, or the super admin). */
export function activate(learnerId: string, courseId: string, via: "free" | "paystack" | "admin", extra: { amount?: number; reference?: string } = {}) {
  const now = new Date().toISOString();
  const found = enrolmentOf(learnerId, courseId);
  if (found?.status === "active") return found;
  return saveEnrolment({
    id: found?.id ?? `en_${crypto.randomBytes(6).toString("hex")}`,
    learnerId, courseId, status: "active", createdAt: found?.createdAt ?? now, activatedAt: now, via,
    amount: extra.amount, reference: extra.reference, done: found?.done ?? [],
  });
}

export function removeEnrolment(learnerId: string, courseId: string) {
  const found = enrolmentOf(learnerId, courseId);
  if (!found) return false;
  setPlatformSettings({ enrolments: allEnrolments().filter((e) => e.id !== found.id) });
  return true;
}

export function markLesson(learnerId: string, courseId: string, lessonId: string, done: boolean) {
  const found = enrolmentOf(learnerId, courseId);
  if (!found || found.status !== "active") return { error: "Enroll in this course first." };
  if (!course(courseId)?.lessons?.some((l) => l.id === lessonId)) return { error: "That lesson no longer exists." };
  const set = new Set(found.done ?? []);
  if (done) set.add(lessonId); else set.delete(lessonId);
  return { enrolment: saveEnrolment({ ...found, done: [...set] }) };
}

/** Everything the learning dashboard needs for one learner. Lessons only for courses they can open. */
export function dashboardFor(learner: LearnerRecord) {
  const mine = allEnrolments().filter((e) => e.learnerId === learner.id);
  const courses = allCourses()
    .filter((c) => c.published || mine.some((e) => e.courseId === c.id && e.status === "active"))
    .map((c) => {
      const enrolment = mine.find((e) => e.courseId === c.id) ?? null;
      const open = enrolment?.status === "active";
      const lessons = c.lessons ?? [];
      return {
        id: c.id, title: c.title, summary: c.summary, level: c.level, format: c.format, duration: c.duration,
        price: c.price, startsAt: c.startsAt, imageUrl: c.imageUrl,
        lessonCount: lessons.length,
        status: enrolment ? enrolment.status : null,
        done: open ? (enrolment?.done ?? []).filter((id) => lessons.some((l) => l.id === id)) : [],
        // Before paying: free preview lessons in full, the others by title only (locked).
        lessons: open ? lessons : lessons.map((l) => (l.preview ? l : { id: l.id, title: l.title, locked: true })),
        language: c.language ?? "English",
        previewUrl: c.previewUrl,
        /** The extra link (WhatsApp group, live class…) and other hosts, only for learners on the course. */
        link: open && c.enrollUrl ? { url: c.enrollUrl, label: c.enrollLabel || "Open link" } : null,
        platforms: open ? c.platforms ?? [] : (c.platforms ?? []).map((p) => ({ name: p.name })),
      };
    });
  return { learner: learnerView(learner), courses, payOnline: paystackEnabled(), payPrompt: promptReady(), currency: billingCurrency() };
}

// ---- paying for a course on Paystack -----------------------------------------------

/** Enroll: a free course opens at once; a paid one returns Paystack's checkout link. */
export async function enroll(learner: LearnerRecord, courseId: string, callbackUrl: string) {
  const c = course(courseId);
  if (!c || !c.published) return { error: "This course is not open for enrolment." };
  const found = enrolmentOf(learner.id, courseId);
  if (found?.status === "active") return { active: true as const };
  if (!(c.price > 0)) {
    activate(learner.id, courseId, "free");
    addAudit({ type: "learner", text: `${learner.name} enrolled in "${c.title}" (free)`, actor: nameOf(learner) });
    return { active: true as const };
  }
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact support to join this course." };
  const reference = `HSC-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
  const result = await takePayment("/transaction/initialize", "course", {
    email: learner.email || standInEmail(learner.phone ?? ""),
    amount: Math.round(c.price * 100),
    currency: billingCurrency(),
    reference,
    callback_url: callbackUrl,
    metadata: { kind: "hotspotpro-course", learnerId: learner.id, courseId, price: c.price },
  });
  if (!result.ok || typeof result.data.authorization_url !== "string") return { error: result.message || "Could not start the payment." };
  if (!savePending(learner.id, courseId, reference)) return { active: true as const };
  return { url: result.data.authorization_url as string, reference };
}

/** A place that waits for this payment. False when the course was opened in the meantime. */
function savePending(learnerId: string, courseId: string, reference: string) {
  const found = enrolmentOf(learnerId, courseId), now = new Date().toISOString();
  if (found?.status === "active") return false;
  saveEnrolment({
    id: found?.id ?? `en_${crypto.randomBytes(6).toString("hex")}`, learnerId, courseId, status: "pending", createdAt: found?.createdAt ?? now, reference, startedAt: now,
    tried: [found?.reference, ...(found?.tried ?? [])].filter((r): r is string => !!r).slice(0, 5), done: found?.done ?? [],
  });
  return true;
}
const ownerOf = (learnerId: string, courseId: string): PromptOwner => ({
  mine: (tx) => courseMeta(tx).learnerId === learnerId && courseMeta(tx).courseId === courseId,
  paid: (tx) => { applyCoursePayment(tx); return { message: "Payment received. The course is open." }; },
});

/** Sends the Mobile Money PIN prompt for a course to the learner's phone. */
export async function promptCourse(learner: LearnerRecord, courseId: string, phoneIn: unknown): Promise<PromptState | { error: string }> {
  const c = course(courseId);
  if (!c || !c.published || !(c.price > 0)) return { error: "This course is not open for payment." };
  if (!promptReady()) return { error: "Mobile Money is not open right now. Pay with a card instead." };
  const to = promptPhone(phoneIn);
  if ("error" in to) return to;
  // The try before this one may have been approved after all: nobody pays twice.
  const before = await coursePrompt(learner, courseId);
  if (!("error" in before) && before.status === "paid") return before;
  const reference = `HSC-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
  savePending(learner.id, courseId, reference);
  const { started: _started, ...state } = await sendPrompt("course", to, { email: learner.email, amount: c.price, currency: billingCurrency(), reference, metadata: { kind: "hotspotpro-course", learnerId: learner.id, courseId, price: c.price } }, ownerOf(learner.id, courseId));
  return state;
}
/** How far the payment of a course is. */
export async function coursePrompt(learner: LearnerRecord, courseId: string): Promise<PromptState | { error: string }> {
  const e = enrolmentOf(learner.id, courseId);
  if (e?.status === "active") return { status: "paid", message: "The course is open." };
  return e?.reference ? promptState(e.reference, ownerOf(learner.id, courseId)) : { error: "No payment was started for this course." };
}
export async function courseCode(learner: LearnerRecord, courseId: string, otp: unknown): Promise<PromptState | { error: string }> {
  const e = enrolmentOf(learner.id, courseId);
  return e?.reference ? promptCode(e.reference, otp, ownerOf(learner.id, courseId)) : { error: "No payment was started for this course." };
}

type Tx = { status?: string; reference?: string; amount?: number; currency?: string; metadata?: unknown };
function courseMeta(tx: Tx) {
  const raw = typeof tx.metadata === "string" ? (() => { try { return JSON.parse(tx.metadata as string); } catch { return {}; } })() : tx.metadata ?? {};
  return raw as { kind?: string; learnerId?: string; courseId?: string };
}
export function isCoursePayment(tx: Tx) {
  return courseMeta(tx).kind === "hotspotpro-course";
}

/** A successful Paystack payment for a course: open it for the learner. Safe to call more than once. */
export function applyCoursePayment(tx: Tx) {
  const meta = courseMeta(tx);
  if (meta.kind !== "hotspotpro-course" || !meta.learnerId || !meta.courseId) return { applied: false, message: "Not a course payment." };
  if (tx.status !== "success") return { applied: false, message: "The payment did not go through." };
  const c = course(meta.courseId);
  const learner = findLearner(meta.learnerId);
  const fresh = noteLanded("course", tx, `${learner?.name ?? "A learner"}: ${c?.title ?? "a course that was deleted"}`);
  if (!c || !learner) return { applied: false, message: "The course or learner no longer exists." };
  // The amount was fixed by this server when checkout started, so a later price change is honoured as agreed.
  const paid = (tx.amount ?? 0) / 100;
  const before = enrolmentOf(learner.id, c.id);
  if (before?.status === "active") {
    if (fresh && before.reference !== tx.reference) addAudit({ type: "billing", text: `${learner.name} paid again for "${c.title}", which was already open: ${tx.currency ?? ""} ${paid}, reference ${tx.reference}. Send that payment back from Paystack.`, actor: "paystack" });
    return { applied: false, message: "Already open." };
  }
  activate(learner.id, c.id, "paystack", { amount: paid, reference: tx.reference });
  addAudit({ type: "learner", text: `${learner.name} paid ${tx.currency ?? ""} ${paid} for "${c.title}"`, actor: nameOf(learner) });
  return { applied: true, message: "Payment received. The course is open." };
}

export async function verifyCoursePayment(learnerId: string, reference: string) {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!REFERENCE.test(reference)) return { error: "Unknown payment." };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!result.ok) return { error: result.message };
  const tx = result.data as Tx;
  if (courseMeta(tx).learnerId !== learnerId) return { error: "This payment belongs to someone else." };
  if (tx.status !== "success") return { error: tx.status === "abandoned" ? "The payment was not finished." : "The payment did not go through." };
  return { ok: true, ...applyCoursePayment(tx) };
}

// ---- lessons (super admin) ---------------------------------------------------------

/** Check and tidy a course's lessons as sent by the super admin's editor. */
export function cleanLessons(input: unknown): { error: string } | LessonRecord[] {
  if (!Array.isArray(input)) return { error: "Lessons must be a list." };
  if (input.length > 200) return { error: "A course can have up to 200 lessons." };
  const out: LessonRecord[] = [];
  for (const [i, raw] of input.entries()) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const title = text(row.title, 150);
    if (!title) return { error: `Lesson ${i + 1} needs a title.` };
    let videoUrl = text(row.videoUrl, 500) || undefined;
    if (videoUrl) {
      try {
        const u = new URL(/^[a-z]+:\/\//i.test(videoUrl) ? videoUrl : `https://${videoUrl}`);
        if (u.protocol !== "https:" && u.protocol !== "http:") return { error: `Lesson ${i + 1}: the video must be a web address.` };
        videoUrl = u.toString();
      } catch {
        return { error: `Lesson ${i + 1}: the video must be a web address.` };
      }
    }
    const id = typeof row.id === "string" && /^ls_[a-f0-9]{8,}$/.test(row.id) ? row.id : `ls_${crypto.randomBytes(5).toString("hex")}`;
    out.push({ id, title, videoUrl, notes: text(row.notes, 20000) || undefined, preview: row.preview === true || undefined });
  }
  return out;
}
