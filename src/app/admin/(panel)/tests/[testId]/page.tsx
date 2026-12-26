import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AccessRow, QuestionPreview, StatusControls } from "@/components/admin/test-controls";
import { requireAdmin } from "@/lib/admin";
import { must, serviceClient } from "@/lib/supabase/service";

export default async function TestPage({ params }: PageProps<"/admin/tests/[testId]">) {
  await requireAdmin();
  const { testId } = await params;
  if (!z.uuid().safeParse(testId).success) notFound();
  const db = serviceClient();
  const [test, questions, access, attempts] = await Promise.all([
    db.from("tests").select("id, title, level, duration_minutes, status, chapters (number, title)").eq("id", testId).maybeSingle(),
    db.from("questions").select("id, position, prompt, code, options, correct_option_id, explanation").eq("test_id", testId).order("position"),
    db.from("test_access").select("section, is_open, answers_released, attempts_allowed").eq("test_id", testId).order("section"),
    db.from("attempts").select("id", { count: "exact", head: true }).eq("test_id", testId),
  ]);
  const t = must(test);
  if (!t) notFound();
  const chapter = t.chapters as unknown as { number: number; title: string };
  const count = attempts.count ?? 0;
  return (
    <>
      <Link href="/admin/tests" className="link">
        All tests
      </Link>
      <p className="text-omr">
        Chapter {chapter.number}: {chapter.title}
      </p>
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <p>
        {t.status === "published" ? "Published" : "Draft"}, {t.level}, {t.duration_minutes} minutes, {count}{" "}
        {count === 1 ? "attempt" : "attempts"}
      </p>
      <StatusControls testId={t.id} status={t.status} attempts={count} />
      <section className="mt-8">
        <h2 className="text-lg font-semibold">Sections</h2>
        {t.status === "draft" && <p className="text-soft">Students see nothing until the test is published.</p>}
        <ul className="mt-2">
          {must(access).map((a) => (
            <AccessRow key={a.section} testId={t.id} access={a} />
          ))}
        </ul>
      </section>
      <QuestionPreview questions={must(questions)} />
    </>
  );
}
