import { Filters } from "@/components/admin/filters";
import { asSection, listChapters, requireAdmin } from "@/lib/admin";
import { rpc } from "@/lib/supabase/service";
import type { Option } from "@/lib/types";

type Analysis = {
  attempts: number;
  questions: {
    id: string;
    position: number;
    prompt: string;
    code: string | null;
    options: Option[];
    correct_option_id: string;
    right_count: number;
    pct: number | null;
  }[];
};

export default async function AnalysisPage({ searchParams }: PageProps<"/admin/analysis">) {
  await requireAdmin();
  const q = await searchParams;
  const chapters = await listChapters();
  const section = asSection(q.section);
  const tests = chapters.flatMap((c) => c.tests.map((t) => ({ ...t, chapter: c })));
  const test = tests.find((t) => t.id === q.test) ?? tests.find((t) => t.status === "published") ?? tests[0];
  await rpc("finalise_expired");
  const data = test ? await rpc<Analysis>("admin_analysis", { p_test: test.id, p_section: section }) : null;

  return (
    <>
      <h1 className="text-2xl font-bold">Question analysis</h1>
      <p className="mt-1 text-soft">Hardest questions first, so you know what to teach again.</p>
      <Filters chapters={chapters} section={section} test={test?.id} show={["test"]} allSections />
      {!test || !data ? (
        <p className="mt-6">There are no tests yet. Import a question file first.</p>
      ) : (
        <>
          <h2 className="mt-6 text-lg font-semibold">
            Chapter {test.chapter.number}, {test.title}: {data.attempts}{" "}
            {data.attempts === 1 ? "attempt" : "attempts"}
          </h2>
          {data.attempts === 0 ? (
            <p className="mt-2">Nobody in this view has finished this test yet.</p>
          ) : (
            <ol className="mt-3">
              {data.questions.map((x) => (
                <li key={x.id} className="grid gap-x-6 gap-y-2 border-t border-line py-4 md:grid-cols-[1fr_16rem]">
                  <div className="min-w-0">
                    <p className="whitespace-pre-line font-medium">
                      Q{x.position}. {x.prompt}
                    </p>
                    {x.code && <pre className="code mt-2">{x.code}</pre>}
                    <p className="mt-1 text-soft">Answer: {x.options.find((o) => o.id === x.correct_option_id)?.text}</p>
                  </div>
                  <div title={`${x.right_count} of ${data.attempts} attempts were right`}>
                    <p>
                      <strong>{x.pct}%</strong> got it right
                    </p>
                    <div className="mt-1 h-4 border-l border-soft bg-wash">
                      <div className="h-4 rounded-r bg-omr" style={{ width: `${x.pct}%` }} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </>
  );
}
