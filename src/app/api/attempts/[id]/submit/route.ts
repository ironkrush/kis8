import { z } from "zod";
import { answersSchema } from "@/lib/answers";
import { json, sameOrigin } from "@/lib/api";
import { getStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";

const body = z.object({ answers: answersSchema, auto: z.boolean(), runner: z.uuid() });

export async function POST(request: Request, { params }: RouteContext<"/api/attempts/[id]/submit">) {
  if (!sameOrigin(request)) return json({ result: "forbidden" }, 403);
  const student = await getStudent();
  if (!student) return json({ result: "logged_out" }, 401);
  const { id } = await params;
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success || !z.uuid().safeParse(id).success) return json({ result: "invalid" }, 400);
  const result = await rpc<string>("submit_attempt", {
    p_student: student.id,
    p_attempt: id,
    p_runner: input.data.runner,
    p_answers: input.data.answers,
    p_auto: input.data.auto,
  });
  return json({ result }, { done: 200, not_found: 404, moved: 409 }[result] ?? 400);
}
