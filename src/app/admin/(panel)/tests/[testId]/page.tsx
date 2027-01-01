import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AccessRow, OpenForAll, QuestionPreview, StatusControls } from "@/components/admin/test-controls";
import { Level, Status } from "@/components/brand";
import { requireAdmin } from "@/lib/admin";
import { must, rpc, serviceClient } from "@/lib/supabase/service";

export default async function TestPage({ params }: PageProps<"/admin/tests/[testId]">) {
  await requireAdmin();
  const { testId } = await params;
  if (!z.uuid().safeParse(testId).success) notFound();
  await rpc("finalise_expired"); // also locks the tests whose time is over
  const db = serviceClient();
  const [test, questions, access, attempts] = await Promise.all([
    db.from("tests").select("id, title, level, duration_minutes, status, chapters (number, title)").eq("id", testId).maybeSingle(),
    db.from("questions").select("id, position, prompt, code, options, correct_option_id, explanation").eq("test_id", testId).order("position"),
    db.from("test_access").select("section, is_open, attempts_allowed, answers_released, mode, closes_at").eq("test_id", testId).order("section"),
    db.from("attempts").select("id", { count: "exact", head: true }).eq("test_id", testId),
  ]);
  const t = must(test);
  if (!t) notFound();
  const chapter = t.chapters as unknown as { number: number; title: string };
  const count = attempts.count ?? 0;
  return (
    <>
      <Link href="/admin/tests" className="link">
        <ArrowLeft aria-hidden className="size-4" /> All tests
      </Link>
      <p className="font-bold text-brand">
        Chapter {chapter.number}: {chapter.title}
      </p>
      <h1 className="page-title">{t.title}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-soft">
        <Status status={t.status} /> <Level level={t.level} /> {t.duration_minutes} minutes, {count}{" "}
        {count === 1 ? "attempt" : "attempts"}
      </p>
      <StatusControls testId={t.id} status={t.status} attempts={count} />
      <section className="card mt-6">
        <div className="p-5">
          <h2 className="text-lg font-extrabold">Sections</h2>
          <p className="text-soft">
            {t.status === "draft"
              ? "Students see nothing until the test is published."
              : "Open the test for a section when you want them to take it. Students see only their score at first. When everyone has finished, let the section see the answers."}
          </p>
          {t.status === "published" && (
            <div className="mt-3">
              <OpenForAll
                testId={t.id}
                title={t.title}
                open={must(access).filter((a) => a.is_open).map((a) => a.section)}
                released={must(access).filter((a) => a.answers_released).map((a) => a.section)}
              />
            </div>
          )}
        </div>
        <ul>
          {must(access).map((a) => (
            <AccessRow key={a.section} testId={t.id} access={a} />
          ))}
        </ul>
      </section>
      <QuestionPreview questions={must(questions)} />
    </>
  );
}
