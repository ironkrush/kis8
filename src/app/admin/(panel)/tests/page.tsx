import { ArrowRight, Upload } from "lucide-react";
import Link from "next/link";
import { Level, Status } from "@/components/brand";
import { listChapters, requireAdmin } from "@/lib/admin";
import { must, serviceClient } from "@/lib/supabase/service";

export default async function TestsPage() {
  await requireAdmin();
  const chapters = await listChapters();
  const access = must(await serviceClient().from("test_access").select("test_id, section, is_open, answers_released"));
  const list = (id: string, key: "is_open" | "answers_released") =>
    access.filter((a) => a.test_id === id && a[key]).map((a) => `8-${a.section}`).sort().join(", ");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Tests</h1>
        <Link href="/admin/tests/import" className="btn btn-main">
          <Upload aria-hidden className="size-4" /> Import questions
        </Link>
      </div>
      {chapters.length === 0 && (
        <p className="card mt-5 p-8 text-center text-soft">There are no tests yet. Import a question file to add some.</p>
      )}
      {chapters.map((c) => (
        <section key={c.id} className="mt-6">
          <h2 className="text-lg font-extrabold">
            Chapter {c.number}: {c.title}
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {c.tests.map((t) => (
              <li key={t.id}>
                <Link href={`/admin/tests/${t.id}`} className="card flex h-full flex-col p-5 hover:border-violet hover:shadow-lift">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-lg font-extrabold">{t.title}</span>
                    <ArrowRight aria-hidden className="size-5 text-violet" />
                  </span>
                  <span className="mt-2 flex gap-2">
                    <Status status={t.status} /> <Level level={t.level} />
                  </span>
                  <span className="mt-3 text-sm text-soft">
                    {t.status === "published" ? `Open for: ${list(t.id, "is_open") || "nobody"}` : "Hidden from students"}
                    {list(t.id, "answers_released") && `. Answers released: ${list(t.id, "answers_released")}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
