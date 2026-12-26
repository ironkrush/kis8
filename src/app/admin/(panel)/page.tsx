import { Download } from "lucide-react";
import { Dashboard, type DashboardData } from "@/components/admin/dashboard";
import { Filters } from "@/components/admin/filters";
import { asSection, listChapters, requireAdmin } from "@/lib/admin";
import { rpc } from "@/lib/supabase/service";

export default async function DashboardPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const q = await searchParams;
  const chapters = await listChapters();
  const section = asSection(q.section);
  const chapter = chapters.find((c) => c.id === q.chapter)?.id ?? null;
  const test = chapters.flatMap((c) => c.tests).find((t) => t.id === q.test)?.id ?? null;
  await rpc("finalise_expired");
  const data = await rpc<DashboardData>("admin_dashboard", { p_section: section, p_chapter: chapter, p_test: test });
  const query = new URLSearchParams({ section: section ?? "", chapter: chapter ?? "", test: test ?? "" }).toString();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Dashboard</h1>
        <a href="/api/admin/backup" download className="btn">
          <Download aria-hidden className="size-4" />
          Download full backup
        </a>
      </div>
      <Filters chapters={chapters} section={section} chapter={chapter} test={test} show={["chapter", "test"]} allSections />
      <Dashboard key={query} initial={data} query={query} />
    </>
  );
}
