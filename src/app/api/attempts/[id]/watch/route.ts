import { z } from "zod";
import { json, sameOrigin } from "@/lib/api";
import { getStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";

const body = z.union([
  z.object({ runner: z.uuid(), open: z.literal(true), previous: z.uuid().optional() }),
  z.object({
    runner: z.uuid(),
    leave: z.uuid(),
    reason: z.enum(["tab", "window", "fullscreen", "closed"]),
    away_ms: z.number().int().min(0).max(86_400_000),
    back: z.boolean(),
  }),
]);

/** The test page says that it was opened, or that the student left or came back. */
export async function POST(request: Request, { params }: RouteContext<"/api/attempts/[id]/watch">) {
  if (!sameOrigin(request)) return json({ result: "forbidden" }, 403);
  const student = await getStudent();
  if (!student) return json({ result: "logged_out" }, 401);
  const { id } = await params;
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success || !z.uuid().safeParse(id).success) return json({ result: "invalid" }, 400);
  const d = input.data;
  const who = { p_student: student.id, p_attempt: id, p_runner: d.runner };
  const reply = await ("open" in d
    ? rpc<{ result: string }>("open_attempt", { ...who, p_previous: d.previous ?? null })
    : rpc<{ result: string }>("record_leave", {
        ...who,
        p_leave: d.leave,
        p_reason: d.reason,
        p_away_ms: d.away_ms,
        p_back: d.back,
      }));
  return json(reply, reply.result === "not_found" ? 404 : 200);
}
