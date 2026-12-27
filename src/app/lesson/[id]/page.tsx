import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { LessonFrame } from "@/components/lesson-frame";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { StudentLessons } from "@/lib/types";

export const metadata: Metadata = { title: "Lesson" };

// Outside the (student) layout, so that the lesson gets the whole window.
export default async function LessonPage({ params }: PageProps<"/lesson/[id]">) {
  const { id } = await params;
  const student = await requireStudent();
  await rpc("finalise_expired", { p_student: student.id });
  const { locked, lessons } = await rpc<StudentLessons>("student_lessons", { p_student: student.id });
  const lesson = lessons.find((l) => l.id === id);
  if (!lesson) notFound();
  if (locked)
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
        <Lock aria-hidden className="size-12 text-violet" />
        <h1 className="page-title mt-4">Lessons are locked during a test</h1>
        <p className="mt-2 text-soft">Finish your test first. Then you can carry on from the same place.</p>
        <Link href="/home" className="btn btn-main mt-6">
          Go to my chapters
        </Link>
      </main>
    );
  return <LessonFrame id={id} title={lesson.title} back="/home" src={`/api/lessons/${id}/view`} track />;
}
