import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { grantAttempt } from "@/app/admin/actions";
import { ActionButton } from "@/components/admin/action-button";
import { AnswerReview } from "@/components/answer-review";
import { formatDate, requireAdmin } from "@/lib/admin";
import { must, rpc, serviceClient } from "@/lib/supabase/service";
import type { AttemptResult, HomeChapter } from "@/lib/types";

export default async function StudentMarksPage({ params, searchParams }: PageProps<"/admin/marks/[studentId]">) {
  await requireAdmin();
  const { studentId } = await params;
  const { attempt } = await searchParams;
  if (!z.uuid().safeParse(studentId).success) notFound();
  await rpc("finalise_expired", { p_student: studentId });
  const student = must(
    await serviceClient().from("students").select("name, section, roll_no").eq("id", studentId).maybeSingle(),
  );
  if (!student) notFound();
  const chapters = await rpc<HomeChapter[]>("student_home", { p_student: studentId });
  const open = z.uuid().safeParse(attempt).success
    ? await rpc<AttemptResult | null>("attempt_result", { p_attempt: attempt, p_student: studentId, p_reveal: true })
    : null;

  return (
    <>
      <Link href={`/admin/marks?section=${student.section}`} className="link">
        <ArrowLeft aria-hidden className="size-4" /> 8-{student.section} marks
      </Link>
      <h1 className="page-title">{student.name}</h1>
      <p>
        8-{student.section}, roll number {student.roll_no}
      </p>
      <Link href={`/admin/report?student=${studentId}`} className="btn mt-3">
        <Printer aria-hidden className="size-4" /> Report for parents
      </Link>
      {chapters.length === 0 && <p className="mt-4">No test is published yet.</p>}
      {chapters.map((c) => (
        <section key={c.number} className="card mt-5 p-5">
          <h2 className="text-lg font-extrabold">
            Chapter {c.number}: {c.title}
          </h2>
          <ul className="mt-2">
            {c.tests.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-2">
                <div>
                  <span className="mr-4 font-bold">{t.title}</span>
                  {t.attempts.length === 0 && <span className="text-soft">Not attempted</span>}
                  {t.attempts.map((a, i) => (
                    <Link key={a.id} href={`?attempt=${a.id}#answers`} className="link mr-4">
                      Attempt {i + 1}: {a.status === "in_progress" ? "in progress" : `${a.score} / ${a.total}`}
                      {!a.counts ? " (home practice)" : a.unfinished ? " (unfinished)" : ""}
                    </Link>
                  ))}
                </div>
                {t.class_left > 0 ? (
                  <span className="text-sm text-soft">
                    {t.class_left} class {t.class_left === 1 ? "attempt" : "attempts"} left
                  </span>
                ) : (
                  <ActionButton action={grantAttempt.bind(null, studentId, t.id)}>Give another attempt</ActionButton>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {open && (
        <section id="answers" className="mt-10">
          <h2 className="text-2xl font-extrabold">
            {open.title}, attempt {open.attempt_no}
          </h2>
          <p>
            {open.status === "in_progress" ? "In progress" : `Score ${open.score} / ${open.total}`}. Started{" "}
            {formatDate(open.started_at)}
            {open.submitted_at && `, finished ${formatDate(open.submitted_at)}`}
            {open.status === "auto_submitted" && (open.end_reason ? " (stopped for leaving the test)" : " (time ran out)")}.
          </p>
          <AnswerReview questions={open.questions ?? []} />
        </section>
      )}
    </>
  );
}
