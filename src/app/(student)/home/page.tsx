import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { HomeChapter, HomeTest } from "@/lib/types";

export const metadata: Metadata = { title: "Chapters" };

function TestRow({ test }: { test: HomeTest }) {
  const running = test.attempts.find((a) => a.status === "in_progress");
  const done = test.attempts.filter((a) => a.status !== "in_progress");
  const canStart = !running && test.is_open && !test.answers_released && test.attempts_left > 0;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-3">
      <span className="bubble" aria-hidden>
        {test.number}
      </span>
      <div className="min-w-40 flex-1">
        <p className="font-semibold">{test.title}</p>
        <p className="text-sm text-soft">
          {test.level}, {test.question_count} questions, {test.duration_minutes} minutes
        </p>
        {done.map((a, i) => (
          <Link key={a.id} href={`/attempt/${a.id}/result`} className="link mr-4 text-base">
            {done.length > 1 ? `Attempt ${i + 1}: ` : "Your score: "}
            {a.score} / {a.total}
          </Link>
        ))}
      </div>
      {running ? (
        <Link href={`/attempt/${running.id}`} className="btn btn-main">
          Resume test
        </Link>
      ) : canStart ? (
        <Link href={`/test/${test.id}`} className="btn" aria-label={`Open ${test.title}`}>
          {done.length ? "Try again" : "Open"}
        </Link>
      ) : (
        <span className="text-soft">{done.length ? "Done" : "Not open"}</span>
      )}
    </li>
  );
}

export default async function HomePage() {
  const student = await requireStudent();
  await rpc("finalise_expired", { p_student: student.id });
  const chapters = await rpc<HomeChapter[]>("student_home", { p_student: student.id });

  if (chapters.length === 0)
    return (
      <>
        <h1 className="text-2xl font-bold">No tests yet</h1>
        <p className="mt-2">Your teacher has not added a test yet. Come back when you are told a test is ready.</p>
      </>
    );
  return (
    <>
      <h1 className="text-2xl font-bold">Choose a chapter</h1>
      {chapters.map((c) => {
        const busy = c.tests.some((t) => t.is_open || t.attempts.some((a) => a.status === "in_progress"));
        return (
          <details key={c.number} open={busy || chapters.length === 1} className="mt-4 rounded-md border-2 border-line px-4">
            <summary className="min-h-11 py-3 text-lg font-semibold">
              Chapter {c.number}: {c.title}
            </summary>
            <ul>
              {c.tests.map((t) => (
                <TestRow key={t.id} test={t} />
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}
