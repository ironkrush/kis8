import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AnswerReview } from "@/components/answer-review";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { AttemptResult } from "@/lib/types";

export const metadata: Metadata = { title: "Your result" };

export default async function ResultPage({ params }: PageProps<"/attempt/[id]/result">) {
  const { id } = await params;
  const student = await requireStudent();
  if (!z.uuid().safeParse(id).success) notFound();
  await rpc("finalise_expired", { p_student: student.id });
  const r = await rpc<AttemptResult | null>("attempt_result", { p_attempt: id, p_student: student.id });
  if (!r) notFound();
  if (r.status === "in_progress") redirect(`/attempt/${id}`);

  return (
    <>
      <p className="text-omr">
        Chapter {r.chapter_number}: {r.chapter_title}
      </p>
      <h1 className="text-2xl font-bold">{r.title}</h1>
      <p className="mt-4 text-lg">Your score</p>
      <p className="text-6xl font-bold" data-testid="score">
        {r.score} / {r.total}
      </p>
      {r.status === "auto_submitted" && <p className="mt-2">Time was up, so the test was submitted for you.</p>}
      <p className="mt-2">Your marks are saved.</p>
      <Link href="/home" className="btn mt-5">
        Back to chapters
      </Link>
      {r.questions ? (
        <>
          <h2 className="mt-8 text-xl font-bold">Answers</h2>
          <AnswerReview questions={r.questions} />
        </>
      ) : (
        <p className="mt-6 text-soft">You can see the correct answers here after your teacher releases them.</p>
      )}
    </>
  );
}
