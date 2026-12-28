import { redirect } from "next/navigation";

// Learners are a tab of the Courses page.
export default function LearnersPage() {
  redirect("/super-admin/courses?tab=learners");
}
