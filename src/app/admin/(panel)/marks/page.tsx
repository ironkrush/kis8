import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { Filters } from "@/components/admin/filters";
import { asSection, listChapters, requireAdmin } from "@/lib/admin";
import { getMarks } from "@/lib/marks";

// Colour helps to spot who needs help. The number is always shown too.
const tone = (best: number, total: number) =>
  best >= total * 0.7 ? "bg-leaf-wash text-leaf" : best >= total * 0.4 ? "bg-amber-wash text-amber" : "bg-coral-wash text-coral";

export default async function MarksPage({ searchParams }: PageProps<"/admin/marks">) {
  await requireAdmin();
  const q = await searchParams;
  const chapters = await listChapters();
  const section = asSection(q.section) ?? "A";
  const chapter = chapters.find((c) => c.id === q.chapter) ?? chapters[0];
  if (!chapter)
    return (
      <>
        <h1 className="page-title">Marks</h1>
        <p className="mt-4">There are no chapters yet. Import a question file first.</p>
        <Link href="/admin/tests/import" className="btn mt-4">
          Import questions
        </Link>
      </>
    );
  const marks = await getMarks(section, chapter.id);
  return (
    <>
      <h1 className="page-title">Marks</h1>
      <Filters chapters={chapters} section={section} chapter={chapter.id} show={["chapter"]} />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">
          8-{section}, Chapter {chapter.number}: {chapter.title}
        </h2>
        <span className="flex flex-wrap gap-2">
          <Link href={`/admin/report?section=${section}`} className="btn">
            <Printer aria-hidden className="size-4" /> Parent reports
          </Link>
          <a href={`/api/admin/marks?section=${section}&chapter=${chapter.id}`} download className="btn">
            <Download aria-hidden className="size-4" /> Export CSV
          </a>
        </span>
      </div>
      {marks.students.length === 0 ? (
        <p className="mt-4">
          There are no students in 8-{section}. <Link href="/admin/students" className="link">Add students</Link>
        </p>
      ) : marks.tests.length === 0 ? (
        <p className="mt-4">No test in this chapter is published yet.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-soft">
            Best score of each student in class tests. Home practice is not shown. A dash means not attempted. Green is 70% or more, orange is 40% to 69%, red is below 40%. Choose a name to see every attempt.
          </p>
          <div className="card mt-3 overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Roll</th>
                  <th>Name</th>
                  {marks.tests.map((t) => (
                    <th key={t.id} title={t.title} className="text-center">
                      Test {t.number}
                      <span className="block text-sm font-normal text-soft">/ {t.total}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {marks.students.map((s) => (
                  <tr key={s.id}>
                    <td>{s.roll_no}</td>
                    <td>
                      <Link href={`/admin/marks/${s.id}`} className="link">
                        {s.name}
                      </Link>
                      {!s.active && <span className="text-soft"> (inactive)</span>}
                    </td>
                    {marks.tests.map((t) => {
                      const cell = s.scores[t.id];
                      return (
                        <td key={t.id} className="text-center tabular-nums">
                          {cell?.best != null ? (
                            <strong className={`inline-block min-w-10 rounded-lg px-2 py-1 ${tone(cell.best, t.total)}`}>{cell.best}</strong>
                          ) : cell?.unfinished != null && !cell.in_progress ? (
                            <span className="chip bg-wash text-soft" title={`${cell.unfinished} marks, but less than half was answered`}>
                              Unfinished
                            </span>
                          ) : cell ? (
                            <span className="chip bg-violet-wash text-violet">In progress</span>
                          ) : (
                            <span className="text-soft" aria-label="Not attempted">
                              &ndash;
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
