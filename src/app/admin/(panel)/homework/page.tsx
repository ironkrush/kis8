import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { HomeworkForm } from "@/components/admin/homework-form";
import { ActionButton } from "@/components/admin/action-button";
import { deleteHomework } from "@/app/admin/actions";
import { listChapters, requireAdmin } from "@/lib/admin";
import { type AdminHomework, dueText, type HomeworkState, homeworkState, tomorrowEvening } from "@/lib/homework";
import { must, rpc, serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Homework" };

const GROUPS: [HomeworkState[], string, string][] = [
  [["done"], "Done on time", "bg-leaf text-white"],
  [["late"], "Done late", "bg-sun text-ink"],
  [["started"], "Started", "bg-violet text-white"],
  [["waiting", "overdue"], "Not done", "bg-coral text-white"],
];

export default async function HomeworkPage() {
  await requireAdmin();
  await rpc("finalise_expired");
  const [chapters, lessons, list] = await Promise.all([
    listChapters(),
    serviceClient().from("lessons").select("id, title, chapters (number)").order("position").then(must),
    rpc<AdminHomework[]>("admin_homework"),
  ]);
  const now = new Date().getTime();
  return (
    <>
      <h1 className="page-title">Homework</h1>
      <p className="mt-1 text-soft">Students see it at the top of their page. Here you see who has done it, in the order of the roll numbers.</p>
      <HomeworkForm
        due={tomorrowEvening(now)}
        chapters={chapters.map((c) => ({
          number: c.number,
          items: [
            ...lessons
              .filter((l) => (l.chapters as unknown as { number: number }).number === c.number)
              .map((l) => ({ value: `lesson:${l.id}`, label: `Lesson: ${l.title}` })),
            ...c.tests.filter((t) => t.status === "published").map((t) => ({ value: `test:${t.id}`, label: `Test: ${t.title}` })),
          ],
        }))}
      />
      {list.length === 0 && <p className="card mt-5 p-6 text-soft">No homework yet.</p>}
      <ul className="mt-5 space-y-4">
        {list.map((h) => {
          const over = Date.parse(h.due_at) <= now;
          const states = h.students.map((s) => ({ ...s, state: homeworkState({ ...h, ...s }, now) }));
          // After the due time, "started" is still not done.
          const groups = GROUPS.map(([keys, word, look]) => ({ word, look, people: states.filter((s) => keys.includes(s.state)) }));
          return (
            <li key={h.id} className="card p-5" data-testid="homework">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-brand">
                    8-{h.section}, Chapter {h.chapter_number}, {h.kind}
                  </p>
                  <h2 className="text-lg leading-tight font-extrabold">{h.title}</h2>
                  <p className={`text-sm ${over ? "font-bold text-coral" : "text-soft"}`}>
                    {over ? "Was due" : "Due"} {dueText(h.due_at, now)}
                  </p>
                </div>
                <ActionButton action={deleteHomework.bind(null, h.id)} confirm="Remove this homework? Lessons, tests and marks are not changed.">
                  Remove
                </ActionButton>
              </div>
              <div aria-hidden className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full bg-wash">
                {groups.map((g) => g.people.length > 0 && <span key={g.word} className={g.look} style={{ flexGrow: g.people.length }} />)}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {groups.map((g) => (
                  <details key={g.word} className="group rounded-xl border border-line px-3 py-2">
                    <summary className="flex min-h-9 items-center gap-2 font-bold">
                      <span className={`chip tabular-nums ${g.look}`}>{g.people.length}</span> {g.word}
                      <ChevronDown aria-hidden className="ml-auto size-5 shrink-0 text-soft group-open:rotate-180" />
                    </summary>
                    <ul className="mt-1 text-sm">
                      {g.people.map((s) => (
                        <li key={s.id}>
                          {s.roll_no}. {s.name}
                        </li>
                      ))}
                      {g.people.length === 0 && <li className="text-soft">Nobody</li>}
                    </ul>
                  </details>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
