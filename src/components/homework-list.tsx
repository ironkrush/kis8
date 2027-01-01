import { AlarmClock, ArrowRight, CircleCheckBig, CircleDashed, type LucideIcon, NotebookPen } from "lucide-react";
import Link from "next/link";
import { dueText, type HomeworkState, homeworkState, type StudentHomework } from "@/lib/homework";
import { canStart, running } from "@/lib/next-step";
import type { HomeTest } from "@/lib/types";

const LOOKS: Record<HomeworkState, [string, LucideIcon, string]> = {
  done: ["Done on time", CircleCheckBig, "bg-leaf-wash text-leaf"],
  late: ["Done late", CircleCheckBig, "bg-amber-wash text-amber"],
  overdue: ["Past its time", AlarmClock, "bg-coral-wash text-coral"],
  started: ["Started", CircleDashed, "bg-violet-wash text-violet"],
  waiting: ["To do", CircleDashed, "bg-wash text-soft"],
};

export function HomeworkList({ list, tests, now }: { list: StudentHomework[]; tests: HomeTest[]; now: number }) {
  return (
    <section className="card p-4 sm:p-5" aria-label="Homework">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <NotebookPen aria-hidden className="size-5 text-violet" /> Homework
      </h2>
      <ul className="mt-2">
        {list.map((h) => {
          const state = homeworkState(h, now);
          const [word, Icon, look] = LOOKS[state];
          const test = tests.find((t) => t.id === h.test_id);
          const go = h.lesson_id ? `/lesson/${h.lesson_id}` : test && (running(test) ? `/attempt/${running(test)!.id}` : canStart(test) ? `/test/${test.id}` : null);
          return (
            <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-2.5">
              <span className="min-w-52 flex-1 leading-snug">
                <strong className="block">
                  Chapter {h.chapter_number}: {h.title}
                </strong>
                <span className="text-sm text-soft">
                  {h.lesson_id ? "Lesson" : "Test"}, due {dueText(h.due_at, now)}
                </span>
              </span>
              <span className={`chip ${look}`}>
                <Icon aria-hidden className="size-4" /> {word}
              </span>
              {!h.done_at &&
                (go ? (
                  <Link href={go} prefetch={false} aria-label={`Do homework: ${h.title}`} className="btn">
                    {h.started ? "Continue" : "Start"} <ArrowRight aria-hidden className="size-4" />
                  </Link>
                ) : (
                  <span className="text-sm text-soft">Not open now. Ask your teacher.</span>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
