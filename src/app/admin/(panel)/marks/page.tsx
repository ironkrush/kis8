import Link from "next/link";
import { Filters } from "@/components/admin/filters";
import { asSection, listChapters, requireAdmin } from "@/lib/admin";
import { getMarks } from "@/lib/marks";

export default async function MarksPage({ searchParams }: PageProps<"/admin/marks">) {
  await requireAdmin();
  const q = await searchParams;
  const chapters = await listChapters();
  const section = asSection(q.section) ?? "A";
  const chapter = chapters.find((c) => c.id === q.chapter) ?? chapters[0];
  if (!chapter)
    return (
      <>
        <h1 className="text-2xl font-bold">Marks</h1>
        <p className="mt-4">There are no chapters yet. Import a question file first.</p>
        <Link href="/admin/tests/import" className="btn mt-4">
          Import questions
        </Link>
      </>
    );
  const marks = await getMarks(section, chapter.id);
  return (
    <>
      <h1 className="text-2xl font-bold">Marks</h1>
      <Filters chapters={chapters} section={section} chapter={chapter.id} show={["chapter"]} />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          8-{section}, Chapter {chapter.number}: {chapter.title}
        </h2>
        <a href={`/api/admin/marks?section=${section}&chapter=${chapter.id}`} download className="btn">
          Export CSV
        </a>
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
            Best score of each student. A dash means not attempted. Choose a name to see every attempt.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-ink">
                  <th className="py-2 pr-3">Roll</th>
                  <th className="pr-3">Name</th>
                  {marks.tests.map((t) => (
                    <th key={t.id} title={t.title} className="px-2 text-center">
                      Test {t.number}
                      <span className="block text-sm font-normal text-soft">/ {t.total}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {marks.students.map((s) => (
                  <tr key={s.id} className="border-b border-line hover:bg-wash">
                    <td className="pr-3">{s.roll_no}</td>
                    <td className="pr-3">
                      <Link href={`/admin/marks/${s.id}`} className="link">
                        {s.name}
                      </Link>
                      {!s.active && <span className="text-soft"> (inactive)</span>}
                    </td>
                    {marks.tests.map((t) => {
                      const cell = s.scores[t.id];
                      return (
                        <td key={t.id} className="px-2 text-center tabular-nums">
                          {cell?.best != null ? (
                            <strong>{cell.best}</strong>
                          ) : cell ? (
                            <span className="text-sm">In progress</span>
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
