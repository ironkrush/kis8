import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StartForm } from "@/components/start-form";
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

  return (
    <>
      <p className="text-omr">
        Chapter {chapter.number}: {chapter.title}
      </p>
      <h1 className="text-2xl font-bold">{test.title}</h1>
      <h2 className="mt-6 font-semibold">Read this first</h2>
      <ul className="mt-2 list-disc space-y-2 pl-6">
        <li>
          There are {test.question_count} questions, 1 mark each. Wrong answers do not lose marks.
        </li>
        <li>You have {test.duration_minutes} minutes. The timer starts at once and cannot be paused.</li>
        <li>Your answers save by themselves. If the computer stops, log in again and carry on.</li>
        <li>Your marks count once you submit. When time is up, the test submits by itself.</li>
        <li>
          You have {test.attempts_left} {test.attempts_left === 1 ? "attempt" : "attempts"} left.
        </li>
      </ul>
      <StartForm testId={test.id} />
      <Link href="/home" className="link mt-2">
        Back to chapters
      </Link>
    </>
  );
}
