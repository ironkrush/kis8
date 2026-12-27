import { z } from "zod";
import { getAdmin } from "@/lib/admin";
import { lessonPage, noLesson } from "@/lib/lesson-page";
import { must, serviceClient } from "@/lib/supabase/service";

/** A lesson for the teacher, for the projector. Nothing is tracked. */
export async function GET(_: Request, { params }: RouteContext<"/api/admin/lessons/[id]">) {
  if (!(await getAdmin())) return noLesson(401);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return noLesson(404);
  const lesson = must<{ html: string } | null>(await serviceClient().from("lessons").select("html").eq("id", id).maybeSingle());
  return lesson ? lessonPage(lesson.html, null) : noLesson(404);
}
