import { z } from "zod";
import { answersSchema } from "@/lib/answers";
import { json, sameOrigin } from "@/lib/api";
import { getStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";

const STATUS: Record<string, number> = { saved: 200, finished: 409, late: 409, moved: 409, not_found: 404, invalid: 400 };
const body = z.object({ answers: answersSchema.min(1), runner: z.uuid() });

export async function POST(request: Request, { params }: RouteContext<"/api/attempts/[id]/answers">) {
  if (!sameOrigin(request)) return json({ result: "forbidden" }, 403);
  const student = await getStudent();
  if (!student) return json({ result: "logged_out" }, 401);
  const { id } = await params;
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success || !z.uuid().safeParse(id).success) return json({ result: "invalid" }, 400);
  const saved = await rpc<{ result: string; remaining_ms?: number }>("save_answers", {
    p_student: student.id,
    p_attempt: id,
    p_runner: input.data.runner,
    p_answers: input.data.answers,
  });
  return json(saved, STATUS[saved.result] ?? 500);
}
