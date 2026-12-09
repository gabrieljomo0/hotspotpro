import { NextResponse } from "next/server";
import { learnerIdFromRequest } from "./auth";
import { findLearner } from "./learning";
import type { LearnerRecord } from "./store";

/** The signed-in learner, or a 401 answer to send back. */
export function requireLearner(request: Request): { learner: LearnerRecord } | { denied: Response } {
  const learner = findLearner(learnerIdFromRequest(request));
  if (!learner || learner.suspended) return { denied: NextResponse.json({ message: "Sign in to your learning account." }, { status: 401 }) };
  return { learner };
}
