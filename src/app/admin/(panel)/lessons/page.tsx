import { CircleCheckBig, Presentation } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LessonToggles } from "@/components/admin/lesson-toggle";
import { asSection, formatDate, requireAdmin } from "@/lib/admin";
import { rpc } from "@/lib/supabase/service";
import type { AdminLessons, LessonProgress } from "@/lib/types";

export const metadata: Metadata = { title: "Lessons" };

const pct = (p: LessonProgress) => (p.done ? 100 : p.total ? Math.min(99, Math.round((100 * p.seen) / p.total)) : 0);

function Bar({ p }: { p: LessonProgress }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className="h-2 w-16 overflow-hidden rounded-full bg-violet-wash">
        <span className={`block h-full rounded-full ${p.done ? "bg-leaf" : "bg-violet"}`} style={{ width: `${pct(p)}%` }} />
      </span>
      {p.done ? (
        <span className="flex items-center gap-1 font-bold text-leaf">
          <CircleCheckBig aria-hidden className="size-4" /> Finished
        </span>
      ) : (
        `${pct(p)}%`
      )}
    </span>
  );
}

export default async function LessonsPage({ searchParams }: PageProps<"/admin/lessons">) {
  await requireAdmin();
  const q = await searchParams;
  const section = asSection(q.section) ?? "A";
  const { lessons, students } = await rpc<AdminLessons>("admin_lessons", { p_section: section });
  const one = lessons.find((l) => l.id === q.lesson);
  const count = (id: string) => {
    const all = students.map((s) => s.progress[id]);
    const finished = all.filter((p) => p?.done).length;
    return { finished, started: all.filter(Boolean).length - finished, not: all.filter((p) => !p).length };
  };

  return (
    <>
      <h1 className="page-title">Lessons</h1>
      <p className="mt-1 text-soft">Open a lesson to teach from it, choose which sections see it, and check how far each student has got.</p>
      {lessons.length === 0 && <p className="card mt-5 p-6 text-soft">There are no lessons yet.</p>}
      <ul className="mt-5 space-y-3">
        {lessons.map((l) => (
          <li key={l.id} className="card flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:px-5">
            <span className="min-w-56 flex-1">
              <span className="block text-sm font-bold text-brand">Chapter {l.chapter_number}</span>
              <span className="block text-lg leading-tight font-extrabold">{l.title}</span>
            </span>
            <LessonToggles lessonId={l.id} title={l.title} visible={l.visible} />
            <Link href={`/admin/lesson/${l.id}`} prefetch={false} aria-label={`Teach: ${l.title}`} className="btn btn-main">
              <Presentation aria-hidden className="size-4" /> Teach
            </Link>
          </li>
        ))}
      </ul>

      {lessons.length > 0 && (
        <section id="progress" className="mt-8">
          <h2 className="text-xl font-extrabold">Progress of 8-{section}</h2>
          <p className="text-soft">This shows what a student has opened, not what they have understood. The tests show that.</p>
          <form action="/admin/lessons#progress" className="no-print card mt-3 flex flex-wrap items-end gap-3 p-4">
            <label>
              <span className="mb-1 block text-sm font-bold">Section</span>
              <select key={section} name="section" defaultValue={section} className="field">
                {["A", "B", "C"].map((s) => (
                  <option key={s} value={s}>
                    8-{s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-1 block text-sm font-bold">Lesson</span>
              <select key={one?.id} name="lesson" defaultValue={one?.id ?? ""} className="field max-w-80">
                <option value="">All lessons</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    Ch {l.chapter_number}: {l.title}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-main">Show</button>
          </form>

          {one && (
            <p className="mt-4 flex flex-wrap gap-2">
              <span className="chip bg-leaf-wash text-leaf">{count(one.id).finished} finished</span>
              <span className="chip bg-violet-wash text-violet">{count(one.id).started} still learning</span>
              <span className="chip bg-coral-wash text-coral">{count(one.id).not} not started</span>
            </p>
          )}
          <div className="card mt-4 overflow-x-auto">
            <table className="table text-base">
              <thead>
                <tr>
                  <th>Roll</th>
                  <th>Name</th>
                  {one ? (
                    <>
                      <th>Opened</th>
                      <th>Stopped at</th>
                      <th>Last opened</th>
                    </>
                  ) : (
                    lessons.map((l) => (
                      <th key={l.id} className="min-w-36 align-bottom">
                        <Link href={`/admin/lessons?section=${section}&lesson=${l.id}#progress`} className="text-violet hover:underline">
                          Ch {l.chapter_number}: {l.title}
                        </Link>
                        <span className="block font-normal">
                          {count(l.id).finished} finished, {count(l.id).not} not started
                        </span>
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const p = one && s.progress[one.id];
                  return (
                    <tr key={s.id}>
                      <td>{s.roll_no}</td>
                      <td className="font-bold whitespace-nowrap">{s.name}</td>
                      {one ? (
                        <>
                          <td>{p ? <Bar p={p} /> : <span className="text-coral">Not started</span>}</td>
                          <td>{p?.label}</td>
                          <td className="whitespace-nowrap">{p && formatDate(p.opened_at)}</td>
                        </>
                      ) : (
                        lessons.map((l) => (
                          <td key={l.id}>
                            {s.progress[l.id] ? <Bar p={s.progress[l.id]} /> : <span className="text-soft">Not started</span>}
                          </td>
                        ))
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {students.length === 0 && <p className="p-5 text-soft">There are no students in 8-{section} yet.</p>}
          </div>
        </section>
      )}
    </>
  );
}
