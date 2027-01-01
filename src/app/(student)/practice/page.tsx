import { ArrowLeft, Lock, PartyPopper } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Practice } from "@/components/practice";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { Mistakes } from "@/lib/types";

export const metadata: Metadata = { title: "Practise your mistakes" };

export default async function PracticePage() {
  const student = await requireStudent();
  await rpc("finalise_expired", { p_student: student.id });
  const { locked, left, questions } = await rpc<Mistakes>("mistakes_to_practise", { p_student: student.id });
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/home" className="link">
        <ArrowLeft aria-hidden className="size-4" /> Back to chapters
      </Link>
      <h1 className="page-title">Practise your mistakes</h1>
      {locked ? (
        <p className="card mt-5 flex items-center gap-3 p-6">
          <Lock aria-hidden className="size-6 shrink-0 text-violet" /> You have a test running. Finish it first.
        </p>
      ) : left === 0 ? (
        <p className="card mt-5 flex items-center gap-3 p-6">
          <PartyPopper aria-hidden className="size-6 shrink-0 text-violet" /> No mistakes to practise now. They appear here when your teacher shows
          the answers of a test, or after home practice.
        </p>
      ) : (
        <Practice key={questions.map((q) => q.id).join()} questions={questions} left={left} />
      )}
    </div>
  );
}
