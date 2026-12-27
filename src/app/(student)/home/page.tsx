import {
  ArrowRight,
  Bot,
  ChevronDown,
  CircleCheckBig,
  Clock3,
  Link2,
  type LucideIcon,
  Lock,
  MessagesSquare,
  Play,
  Repeat,
  RotateCcw,
  Table2,
  BookOpen,
  GraduationCap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Level, Wave } from "@/components/brand";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { HomeChapter, HomeLesson, HomeTest, StudentLessons } from "@/lib/types";

export const metadata: Metadata = { title: "Chapters" };

// Each chapter keeps its own colour and picture.
const LOOKS: Record<number, [LucideIcon, string]> = {
  5: [Table2, "from-[#f0621a] to-[#dc2a50]"],
  6: [Link2, "from-[#1787c9] to-[#4c5fe6]"],
  7: [Repeat, "from-[#14794a] to-[#2f9e5b]"],
  8: [MessagesSquare, "from-[#4c5fe6] to-[#7b2ff0]"],
  9: [Bot, "from-[#813588] to-[#b0408f]"],
};

const finished = (t: HomeTest) => t.attempts.filter((a) => a.status !== "in_progress");
const running = (t: HomeTest) => t.attempts.find((a) => a.status === "in_progress");
const ready = (t: HomeTest) => !running(t) && t.is_open && t.attempts_left > 0;
const bestPct = (t: HomeTest) => {
  const all = finished(t).flatMap((a) => (a.score !== null && a.total ? [(100 * a.score) / a.total] : []));
  return all.length ? Math.max(...all) : null;
};

function TestCard({ test }: { test: HomeTest }) {
  const now = running(test);
  const done = finished(test);
  const canStart = ready(test);
  return (
    <li
      className={`flex flex-col rounded-2xl border-2 p-4 ${now || canStart ? "border-[#cdbcf7] bg-paper" : "border-line bg-page"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-extrabold">{test.title}</p>
        <Level level={test.level} />
      </div>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-soft">
        <Clock3 aria-hidden className="size-4" /> {test.question_count} questions, {test.duration_minutes} minutes
      </p>
      {done.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4">
          {done.map((a, i) => (
            <Link key={a.id} href={`/attempt/${a.id}/result`} className="link text-base">
              <CircleCheckBig aria-hidden className="size-4 text-leaf" />
              {done.length > 1 ? `Attempt ${i + 1}: ` : "Your score: "}
              {a.score} / {a.total}
            </Link>
          ))}
        </p>
      )}
      <div className="mt-auto pt-3">
        {now ? (
          <Link href={`/attempt/${now.id}`} className="btn btn-main w-full">
            <Play aria-hidden className="size-4" /> Resume test
          </Link>
        ) : canStart ? (
          <Link href={`/test/${test.id}`} aria-label={`Open ${test.title}`} className="btn btn-main w-full">
            {done.length ? "Try again" : "Open"}
            {done.length ? <RotateCcw aria-hidden className="size-4" /> : <ArrowRight aria-hidden className="size-4" />}
          </Link>
        ) : (
          <p className="flex min-h-11 items-center gap-2 font-bold text-soft">
            {done.length ? <CircleCheckBig aria-hidden className="size-4" /> : <Lock aria-hidden className="size-4" />}
            {done.length ? "Done" : "Not open"}
          </p>
        )}
      </div>
    </li>
  );
}

const learnt = (l: HomeLesson) => (l.done ? 100 : l.total ? Math.min(99, Math.round((100 * l.seen) / l.total)) : 0);

function LessonCard({ lesson, locked }: { lesson: HomeLesson; locked: boolean }) {
  const pct = learnt(lesson);
  const inside = (
    <>
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-lg leading-tight font-extrabold">{lesson.title}</span>
        {lesson.done && <CircleCheckBig aria-label="Finished" className="size-6 shrink-0 text-leaf" />}
      </span>
      <span className="mt-2 flex items-center gap-3">
        <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-violet-wash">
          <span className={`block h-full rounded-full ${lesson.done ? "bg-leaf" : "bg-violet"}`} style={{ width: `${pct}%` }} />
        </span>
        <span className="text-sm text-soft">{pct}%</span>
      </span>
      <span className="mt-auto flex min-h-11 items-end gap-2 pt-2 font-bold text-violet">
        {locked ? (
          <span className="flex items-center gap-2 text-soft">
            <Lock aria-hidden className="size-4" /> Locked during your test
          </span>
        ) : (
          <>
            <span className="min-w-0 truncate">
              {!lesson.opened_at ? "Start learning" : lesson.done ? "Learn again" : `Continue: ${lesson.label ?? "from the start"}`}
            </span>
            <ArrowRight aria-hidden className="mb-1 size-4 shrink-0" />
          </>
        )}
      </span>
    </>
  );
  const look = "flex h-full flex-col rounded-2xl border-2 p-4";
  return (
    <li>
      {locked ? (
        <div className={`${look} border-line bg-page`}>{inside}</div>
      ) : (
        <Link href={`/lesson/${lesson.id}`} prefetch={false} className={`${look} border-[#cdbcf7] bg-paper hover:border-violet hover:bg-violet-wash`}>
          {inside}
        </Link>
      )}
    </li>
  );
}

export default async function HomePage() {
  const student = await requireStudent();
  await rpc("finalise_expired", { p_student: student.id });
  const [withTests, { locked, lessons }] = await Promise.all([
    rpc<HomeChapter[]>("student_home", { p_student: student.id }),
    rpc<StudentLessons>("student_lessons", { p_student: student.id }),
  ]);
  // A chapter can have lessons before it has tests.
  const chapters = [...withTests];
  for (const l of lessons)
    if (!chapters.some((c) => c.number === l.chapter_number))
      chapters.push({ number: l.chapter_number, title: l.chapter_title, tests: [] });
  chapters.sort((a, b) => a.number - b.number);
  const last = lessons
    .filter((l) => l.opened_at && !l.done)
    .sort((a, b) => Date.parse(b.opened_at!) - Date.parse(a.opened_at!))[0];

  const tests = chapters.flatMap((c) => c.tests);
  const scores = tests.flatMap((t) => bestPct(t) ?? []);
  const open = tests.filter((t) => running(t) || ready(t)).length;
  const stats = [
    ["Ready for you", String(open)],
    ["Tests done", `${scores.length} of ${tests.length}`],
    ["Average score", scores.length ? `${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}%` : "None yet"],
  ];

  return (
    <>
      <div className="hero">
        <div className="mx-auto max-w-5xl px-4 pt-7 pb-2">
          <h1 className="text-3xl font-black tracking-tight">
            {chapters.length === 0 ? "Nothing here yet" : "Choose a chapter"}
          </h1>
          <p className="mt-1 text-white/85">
            {chapters.length === 0
              ? "Your teacher has not added a lesson or a test yet. Come back later."
              : open
                ? `${open} ${open === 1 ? "test is" : "tests are"} ready for you.`
                : "No test is open for you now. You can learn from the lessons and look at your scores."}
          </p>
          {chapters.length > 0 && (
            <dl className="mt-5 grid grid-cols-3 gap-2 sm:max-w-xl sm:gap-4">
              {stats.map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-white/15 px-3 py-2 sm:px-4 sm:py-3">
                  <dt className="text-sm text-white/90">{label}</dt>
                  <dd className="text-lg font-extrabold sm:text-2xl">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {last && !locked && (
            <Link
              href={`/lesson/${last.id}`}
              prefetch={false}
              className="mt-5 flex items-center gap-4 rounded-2xl bg-white p-4 text-ink shadow-lift hover:bg-violet-wash sm:max-w-xl"
            >
              <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-violet text-white">
                <GraduationCap className="size-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-brand">Continue where you left off</span>
                <span className="block truncate text-lg leading-tight font-extrabold">{last.title}</span>
                <span className="block truncate text-sm text-soft">{last.label ?? "From the start"}</span>
              </span>
              <ArrowRight aria-hidden className="size-6 shrink-0 text-violet" />
            </Link>
          )}
        </div>
        <Wave />
      </div>
      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-2 pb-12">
        {chapters.map((c) => {
          const [Icon, colours] = LOOKS[c.number] ?? [BookOpen, "from-[#4c5fe6] to-[#7b2ff0]"];
          const done = c.tests.filter((t) => finished(t).length > 0).length;
          const busy = c.tests.some((t) => t.is_open || running(t)) || last?.chapter_number === c.number;
          const learn = lessons.filter((l) => l.chapter_number === c.number);
          return (
            <details key={c.number} open={busy || chapters.length === 1} className="card group overflow-hidden">
              <summary className="flex items-center gap-4 p-4 sm:p-5">
                <span aria-hidden className={`flex size-14 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br text-white ${colours}`}>
                  <Icon className="size-7" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-brand">Chapter {c.number}</span>
                  <span className="block text-lg leading-tight font-extrabold sm:text-xl">{c.title}</span>
                  <span className="mt-1 block text-sm text-soft">
                    {learn.length > 0 && `Lessons: ${learn.filter((l) => l.done).length} of ${learn.length} finished`}
                    {learn.length > 0 && c.tests.length > 0 && ". "}
                    {c.tests.length > 0 && `Tests: ${done} of ${c.tests.length} done`}
                  </span>
                </span>
                <ChevronDown aria-hidden className="size-6 shrink-0 text-soft group-open:rotate-180" />
              </summary>
              {learn.length > 0 && (
                <section className="px-4 pb-4 sm:px-5 sm:pb-5">
                  <h2 className="mb-2 text-lg font-extrabold">Learn</h2>
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {learn.map((l) => (
                      <LessonCard key={l.id} lesson={l} locked={locked} />
                    ))}
                  </ul>
                </section>
              )}
              {c.tests.length > 0 && (
                <section className="px-4 pb-4 sm:px-5 sm:pb-5">
                  <h2 className="mb-2 text-lg font-extrabold">Tests</h2>
                  <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {c.tests.map((t) => (
                      <TestCard key={t.id} test={t} />
                    ))}
                  </ul>
                </section>
              )}
            </details>
          );
        })}
      </div>
    </>
  );
}
