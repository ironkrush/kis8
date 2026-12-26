import { z } from "zod";
import { json } from "@/lib/api";
import { getStudent } from "@/lib/student";
import { serviceClient } from "@/lib/supabase/service";

/** The real time left, the warnings, and whether another tab or computer has taken over the test. */
export async function GET(request: Request, { params }: RouteContext<"/api/attempts/[id]">) {
  const { id } = await params;
  const student = await getStudent();
  if (!student) return json({ result: "logged_out" }, 401);
  if (!z.uuid().safeParse(id).success) return json({ result: "not_found" }, 404);
  const { data, error } = await serviceClient().rpc("attempt_clock", { p_student: student.id, p_attempt: id });
  if (error) return json({ result: "error" }, 500);
  if (!data) return json({ result: "not_found" }, 404);
  const { runner, ...clock } = data as { runner: string | null; status: string; remaining_ms: number; leaves: number };
  return json({ ...clock, moved: runner !== new URL(request.url).searchParams.get("runner") });
}
