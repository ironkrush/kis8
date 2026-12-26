import { z } from "zod";
import { json } from "@/lib/api";
import { getStudent } from "@/lib/student";
import { serviceClient } from "@/lib/supabase/service";

/** The real time left, for when a computer wakes up or the page is reopened. */
export async function GET(_: Request, { params }: RouteContext<"/api/attempts/[id]">) {
  const { id } = await params;
  const student = await getStudent();
  if (!student) return json({ result: "logged_out" }, 401);
  if (!z.uuid().safeParse(id).success) return json({ result: "not_found" }, 404);
  const { data, error } = await serviceClient().rpc("attempt_clock", { p_student: student.id, p_attempt: id });
  if (error) return json({ result: "error" }, 500);
  return data ? json(data) : json({ result: "not_found" }, 404);
}
