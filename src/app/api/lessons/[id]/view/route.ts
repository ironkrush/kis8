import { z } from "zod";
import { lessonPage, noLesson } from "@/lib/lesson-page";
import { getStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";

type Opened =
  | { result: "not_found" | "locked" }
  | { result: "ok"; html: string; spot: string | null; seen: string[]; state: Record<string, unknown> };

/** The lesson itself, with the place where this student stopped. */
export async function GET(_: Request, { params }: RouteContext<"/api/lessons/[id]/view">) {
  const { id } = await params;
  const student = await getStudent();
  if (!student) return noLesson(401);
  if (!z.uuid().safeParse(id).success) return noLesson(404);
  const lesson = await rpc<Opened>("open_lesson", { p_student: student.id, p_lesson: id });
  if (lesson.result !== "ok") return noLesson(lesson.result === "locked" ? 423 : 404);
  return lessonPage(lesson.html, lesson);
}
