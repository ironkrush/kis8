import { z } from "zod";
import { json, sameOrigin } from "@/lib/api";
import { getStudent, setStudentSession } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";

const step = z.string().regex(/^[0-9.]{1,12}$/);
const body = z.object({
  place: z
    .object({
      spot: step,
      label: z.string().trim().min(1).max(200),
      seen: z.array(step).max(500),
      total: z.number().int().min(1).max(500),
      state: z.record(z.string().max(40), z.unknown()).refine((s) => JSON.stringify(s).length <= 20_000),
    })
    .optional(),
});

/** Saves how far the student got, and says if the lesson may stay open. Without a place it only checks. */
export async function POST(request: Request, { params }: RouteContext<"/api/lessons/[id]">) {
  if (!sameOrigin(request)) return json({ result: "forbidden" }, 403);
  const student = await getStudent();
  if (!student) return json({ result: "logged_out" }, 401);
  const { id } = await params;
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success || !z.uuid().safeParse(id).success) return json({ result: "invalid" }, 400);
  const p = input.data.place;
  const result = await rpc<string>("save_lesson", {
    p_student: student.id,
    p_lesson: id,
    ...(p && { p_spot: p.spot, p_label: p.label, p_seen: p.seen, p_total: p.total, p_state: p.state }),
  });
  // A student who is still learning is not logged out in the middle of a lesson.
  if (p && result === "ok") await setStudentSession(student.id, student.session_version);
  return json({ result });
}
