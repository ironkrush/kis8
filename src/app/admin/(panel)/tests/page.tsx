import { ArrowRight, Upload } from "lucide-react";
import Link from "next/link";
import { OpenForAll } from "@/components/admin/test-controls";
import { Level, Status } from "@/components/brand";
import { listChapters, requireAdmin } from "@/lib/admin";
import { openFor } from "@/lib/open-for";
import { must, rpc, serviceClient } from "@/lib/supabase/service";

export default async function TestsPage() {
  await requireAdmin();
  await rpc("finalise_expired"); // also locks the tests whose time is over
  const chapters = await listChapters();
  const access = must(await serviceClient().from("test_access").select("test_id, section, is_open, answers_released, mode, closes_at").order("section"));
  const sections = (id: string, on: "is_open" | "answers_released") =>
    access.filter((a) => a.test_id === id && a[on]).map((a) => a.section as string);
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
            {c.tests.map((t) => {
              const open = sections(t.id, "is_open");
              return (
                <li key={t.id} className="card flex flex-col hover:border-violet hover:shadow-lift">
                  <Link href={`/admin/tests/${t.id}`} className="flex-1 rounded-2xl p-5 pb-3">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-lg font-extrabold">{t.title}</span>
                      <ArrowRight aria-hidden className="size-5 text-violet" />
                    </span>
                    <span className="mt-2 flex gap-2">
                      <Status status={t.status} /> <Level level={t.level} />
                    </span>
                    <span className={`mt-3 block text-sm ${open.length ? "font-bold text-leaf" : "text-soft"}`}>
                      {t.status !== "published"
                        ? "Hidden from students"
                        : `Open for: ${openFor(access.filter((a) => a.test_id === t.id))}`}
                    </span>
                  </Link>
                  {t.status === "published" && (
                    <div className="px-5 pb-4">
                      <OpenForAll testId={t.id} title={`Chapter ${c.number}, ${t.title}`} open={open} released={sections(t.id, "answers_released")} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
