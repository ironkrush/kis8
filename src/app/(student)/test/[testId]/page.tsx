import { ArrowLeft, Clock3, Dumbbell, FileQuestion, Lightbulb, type LucideIcon, Maximize, MonitorX, RotateCcw, Save, Send, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Level } from "@/components/brand";
import { StartForm } from "@/components/start-form";
import { clockTime } from "@/lib/homework";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { HomeChapter } from "@/lib/types";

export const metadata: Metadata = { title: "Before you start" };

export default async function RulesPage({ params }: PageProps<"/test/[testId]">) {
  const { testId } = await params;
  const student = await requireStudent();
  const chapters = await rpc<HomeChapter[]>("student_home", { p_student: student.id });
  const chapter = chapters.find((c) => c.tests.some((t) => t.id === testId));
  const test = chapter?.tests.find((t) => t.id === testId);
  if (!chapter || !test) redirect("/home");

  const facts = [
    [FileQuestion, test.question_count, test.question_count === 1 ? "question" : "questions"],
    [Clock3, test.duration_minutes, "minutes"],
    [RotateCcw, test.attempts_left, test.attempts_left === 1 ? "attempt left" : "attempts left"],
  ] as const;
  const practice = test.mode === "practice";
  const rules: [LucideIcon, string][] = [
    practice
      ? [Dumbbell, "This is home practice. It is not for marks, and you can try it again."]
      : [Star, "This test counts for your marks."],
    [Star, "Each question has 1 mark. Wrong answers do not lose marks."],
    [Clock3, "The timer starts at once and cannot be paused."],
    [Save, "Your answers save by themselves. If the computer stops, log in again and carry on."],
    [Send, "Your marks count once you submit. When time is up, the test submits by itself."],
    ...(practice
      ? ([[Lightbulb, "You see your score and the correct answers as soon as you finish."]] as [LucideIcon, string][])
      : ([
          [Maximize, "The test opens in full screen. Stay in it: do not open another tab, window or app."],
          [MonitorX, "If you leave the test, you get a warning. The third time, your test is submitted. Your teacher sees every time you leave."],
          [Lightbulb, "You see your score at once, and the correct answers when your teacher shows them."],
        ] as [LucideIcon, string][])),
  ];

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <Link href="/home" className="link">
        <ArrowLeft aria-hidden className="size-4" /> Back to chapters
      </Link>
      <div className="card mt-2 overflow-hidden">
        <div className="hero px-5 py-6 sm:px-8">
          <p className="text-white/85">
            Chapter {chapter.number}: {chapter.title}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-black">{test.title}</h1>
            <Level level={test.level} />
          </div>
        </div>
        <div className="px-5 py-6 sm:px-8">
          <ul className="grid grid-cols-3 gap-3 text-center">
            {facts.map(([Icon, value, label]) => (
              <li key={label} className="rounded-2xl bg-wash px-2 py-3">
                <Icon aria-hidden className="mx-auto size-5 text-violet" />
                <strong className="block text-2xl font-extrabold">{value}</strong>
                <span className="text-sm text-soft">{label}</span>
              </li>
            ))}
          </ul>
          <h2 className="mt-6 text-lg font-extrabold">Read this first</h2>
          <ul className="mt-3 space-y-3">
            {rules.map(([Icon, text]) => (
              <li key={text} className="flex gap-3">
                <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-violet" />
                {text}
              </li>
            ))}
          </ul>
          {test.closes_at && <p className="mt-5 font-bold text-coral">Start before {clockTime(test.closes_at)}. Then you still get the full time.</p>}
          <StartForm testId={test.id} fullScreen={!practice} />
        </div>
      </div>
    </div>
  );
}
