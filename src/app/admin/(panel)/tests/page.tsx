import Link from "next/link";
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
        <h1 className="text-2xl font-bold">Tests</h1>
        <Link href="/admin/tests/import" className="btn btn-main">
          Import questions
        </Link>
      </div>
      {chapters.length === 0 && <p className="mt-4">There are no tests yet. Import a question file to add some.</p>}
      {chapters.map((c) => (
        <section key={c.id} className="mt-6">
          <h2 className="text-lg font-semibold">
            Chapter {c.number}: {c.title}
          </h2>
          <ul>
            {c.tests.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-5 border-t border-line py-1">
                <Link href={`/admin/tests/${t.id}`} className="link min-w-40">
                  {t.title}
                </Link>
                <span className="w-20">{t.level}</span>
                <span className="w-24 font-semibold">{t.status === "published" ? "Published" : "Draft"}</span>
                {t.status === "published" && (
                  <span className="text-soft">
                    Open for: {list(t.id, "is_open") || "nobody"}
                    {list(t.id, "answers_released") && `. Answers released: ${list(t.id, "answers_released")}`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
