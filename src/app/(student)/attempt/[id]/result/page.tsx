import { ArrowLeft, CircleCheckBig, Dumbbell } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AnswerReview } from "@/components/answer-review";
import { Wave } from "@/components/brand";
import { WaitForTeacher } from "@/components/wait-for-teacher";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { AttemptResult, Mistakes } from "@/lib/types";

export const metadata: Metadata = { title: "Your result" };

const message = (pct: number) =>
  pct >= 80 ? "Excellent work!" : pct >= 60 ? "Well done, keep going!" : pct >= 40 ? "Good try. Revise and get stronger." : "Keep practising. You can do this.";

export default async function ResultPage({ params }: PageProps<"/attempt/[id]/result">) {
  const { id } = await params;
  const student = await requireStudent();
  if (!z.uuid().safeParse(id).success) notFound();
  await rpc("finalise_expired", { p_student: student.id });
  const r = await rpc<AttemptResult | null>("attempt_result", { p_attempt: id, p_student: student.id });
  if (!r) notFound();
  if (r.status === "in_progress") redirect(`/attempt/${id}`);
  const toFix = r.questions ? (await rpc<Mistakes>("mistakes_to_practise", { p_student: student.id, p_limit: 0 })).left : 0;
  const pct = r.total ? Math.round((100 * (r.score ?? 0)) / r.total) : 0;

  return (
    <>
      <div className="hero">
        <div className="mx-auto max-w-3xl px-4 pt-7 pb-3 text-center">
          <p className="text-white/85">
            Chapter {r.chapter_number}: {r.chapter_title}
          </p>
          <h1 className="text-2xl font-extrabold">{r.title}</h1>
          <div className="relative mx-auto mt-5 size-52">
            <svg aria-hidden viewBox="0 0 120 120" className="size-full -rotate-90">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="11" />
              {pct > 0 && (
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  stroke="#ffb02e"
                  strokeWidth="11"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray={`${pct} 100`}
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-white/85">Your score</span>
              <span className="text-4xl font-black" data-testid="score">
                {r.score} / {r.total}
              </span>
            </div>
          </div>
          <p className="mt-4 text-xl font-extrabold">{r.unfinished ? "This test was not finished" : message(pct)}</p>
          {r.status === "auto_submitted" && !r.end_reason && (
            <p className="mt-1">Time was up, so the test was submitted for you.</p>
          )}
          <p className="mt-1 inline-flex items-center gap-2 text-white/85">
            <CircleCheckBig aria-hidden className="size-4" /> {r.counts ? "Your marks are saved." : "Home practice. This is not for marks."}
          </p>
        </div>
        <Wave />
      </div>
      <div className="mx-auto max-w-3xl px-4 pt-2 pb-12">
        <Link href="/home" className="btn">
          <ArrowLeft aria-hidden className="size-4" /> Back to chapters
        </Link>
        {toFix > 0 && (
          <Link href="/practice" className="btn btn-main ml-3">
            <Dumbbell aria-hidden className="size-4" /> Practise your mistakes ({toFix})
          </Link>
        )}
        {r.unfinished && r.counts && (
          <p className="card mt-6 p-5">
            You answered {r.answered} of {r.total} questions, so this test is not in your average. Ask your teacher for a second chance.
          </p>
        )}
        {r.end_reason === "left_test" && (
          <div className="alert mt-6">
            <p className="font-bold">You left the test 3 times, so it was submitted.</p>
            <p>If something went wrong with the computer, tell your teacher now and keep this page open.</p>
            {!r.released && <WaitForTeacher />}
          </div>
        )}
        <h2 className="mt-8 text-2xl font-extrabold">Answers</h2>
        {r.questions ? (
          <AnswerReview questions={r.questions} />
        ) : (
          <p className="card mt-4 p-6">Your teacher will show the correct answers when everyone has finished. Come back to this page then.</p>
        )}
      </div>
    </>
  );
}
