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
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Level, Wave } from "@/components/brand";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { HomeChapter, HomeTest } from "@/lib/types";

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
const ready = (t: HomeTest) => !running(t) && t.is_open && !t.answers_released && t.attempts_left > 0;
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

export default async function HomePage() {
  const student = await requireStudent();
  await rpc("finalise_expired", { p_student: student.id });
  const chapters = await rpc<HomeChapter[]>("student_home", { p_student: student.id });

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
            {chapters.length === 0 ? "No tests yet" : "Choose a chapter"}
          </h1>
          <p className="mt-1 text-white/85">
            {chapters.length === 0
              ? "Your teacher has not added a test yet. Come back when you are told a test is ready."
              : open
                ? `${open} ${open === 1 ? "test is" : "tests are"} ready for you.`
                : "No test is open for you now. You can still look at your scores."}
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
        </div>
        <Wave />
      </div>
      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-2 pb-12">
        {chapters.map((c) => {
          const [Icon, colours] = LOOKS[c.number] ?? [BookOpen, "from-[#4c5fe6] to-[#7b2ff0]"];
          const done = c.tests.filter((t) => finished(t).length > 0).length;
          const busy = c.tests.some((t) => t.is_open || running(t));
          return (
            <details key={c.number} open={busy || chapters.length === 1} className="card group overflow-hidden">
              <summary className="flex items-center gap-4 p-4 sm:p-5">
                <span aria-hidden className={`flex size-14 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br text-white ${colours}`}>
                  <Icon className="size-7" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-brand">Chapter {c.number}</span>
                  <span className="block text-lg leading-tight font-extrabold sm:text-xl">{c.title}</span>
                  <span className="mt-2 flex items-center gap-3">
                    <span aria-hidden className="h-2 max-w-48 flex-1 overflow-hidden rounded-full bg-violet-wash">
                      <span className="block h-full rounded-full bg-violet" style={{ width: `${(100 * done) / c.tests.length}%` }} />
                    </span>
                    <span className="text-sm text-soft">
                      {done} of {c.tests.length} done
                    </span>
                  </span>
                </span>
                <ChevronDown aria-hidden className="size-6 shrink-0 text-soft group-open:rotate-180" />
              </summary>
              <ul className="grid gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-5 sm:pb-5 lg:grid-cols-3">
                {c.tests.map((t) => (
                  <TestCard key={t.id} test={t} />
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </>
  );
}
