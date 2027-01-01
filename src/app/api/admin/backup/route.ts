import { getAdmin } from "@/lib/admin";
import { json } from "@/lib/api";
import { must, rpc, serviceClient } from "@/lib/supabase/service";

export const maxDuration = 60;

// Table, columns, and the order that keeps pages from overlapping. PIN hashes and the lesson pages are left out.
const TABLES: [string, string, string[]][] = [
  ["students", "id, name, section, roll_no, active, created_at", ["id"]],
  ["student_seen", "*", ["student_id"]],
  ["chapters", "*", ["id"]],
  ["tests", "*", ["id"]],
  ["questions", "*", ["id"]],
  ["test_access", "*", ["test_id", "section"]],
  ["attempt_grants", "*", ["student_id", "test_id"]],
  ["attempts", "*", ["id"]],
  ["attempt_leaves", "*", ["attempt_id", "id"]],
  ["lessons", "id, chapter_id, slug, title, position, updated_at", ["id"]],
  ["lesson_access", "*", ["lesson_id", "section"]],
  ["lesson_progress", "*", ["student_id", "lesson_id"]],
  ["homework", "*", ["id"]],
  ["fixed_mistakes", "*", ["student_id", "question_id"]],
  ["answers", "*", ["attempt_id", "question_id"]],
];
const PAGE = 1000;

async function* backup() {
  yield `{"made_at":${JSON.stringify(new Date().toISOString())}`;
  for (const [table, columns, order] of TABLES) {
    yield `,\n"${table}":[`;
    for (let from = 0; ; from += PAGE) {
      let query = serviceClient().from(table).select(columns).range(from, from + PAGE - 1);
      for (const column of order) query = query.order(column);
      const rows = must(await query);
      if (rows.length) yield (from ? "," : "") + rows.map((r) => JSON.stringify(r)).join(",\n");
      if (rows.length < PAGE) break;
    }
    yield "]";
  }
  yield "}\n";
}

/** Sent in pieces, so a full term of answers fits. */
export async function GET() {
  if (!(await getAdmin())) return json({ error: "Not allowed" }, 401);
  await rpc("finalise_expired");
  const parts = backup();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="kis8-backup-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
