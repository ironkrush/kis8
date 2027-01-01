import { asSection, getAdmin, listChapters } from "@/lib/admin";
import { json } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { getMarks } from "@/lib/marks";

export async function GET(request: Request) {
  if (!(await getAdmin())) return json({ error: "Not allowed" }, 401);
  const q = new URL(request.url).searchParams;
  const section = asSection(q.get("section"));
  const chapter = (await listChapters()).find((c) => c.id === q.get("chapter"));
  if (!section || !chapter) return json({ error: "Choose a section and chapter" }, 400);

  const marks = await getMarks(section, chapter.id);
  const csv = toCsv([
    ["Section", "Roll no", "Name", ...marks.tests.map((t) => `${t.title} (out of ${t.total})`)],
    ...marks.students.map((s) => [
      `8-${section}`,
      s.roll_no,
      s.name,
      ...marks.tests.map((t) => {
        const cell = s.scores[t.id];
        if (!cell) return "Not attempted";
        return cell.best ?? (cell.in_progress ? "In progress" : `${cell.unfinished} (unfinished)`);
      }),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="marks-8${section}-chapter-${chapter.number}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
