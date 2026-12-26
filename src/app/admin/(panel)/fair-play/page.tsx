import { Copy, DoorOpen, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Filters } from "@/components/admin/filters";
import { asSection, listChapters, requireAdmin } from "@/lib/admin";
import { type FairPlay, type PlayAttempt, REASONS, sameWrongAnswers, tooFast } from "@/lib/fair-play";
import { rpc } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Fair play" };

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit" });
const long = (seconds: number) =>
  seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;

function Who({ a }: { a: PlayAttempt }) {
  return (
    <Link href={`/admin/marks/${a.student_id}?attempt=${a.id}#answers`} className="font-bold text-violet hover:underline">
      8-{a.section} {a.roll_no}. {a.name}
    </Link>
  );
}

export default async function FairPlayPage({ searchParams }: PageProps<"/admin/fair-play">) {
  await requireAdmin();
  const q = await searchParams;
  const chapters = await listChapters();
  const section = asSection(q.section);
  const tests = chapters.flatMap((c) => c.tests.map((t) => ({ ...t, chapter: c })));
  const test = tests.find((t) => t.id === q.test) ?? tests.find((t) => t.status === "published") ?? tests[0];
  await rpc("finalise_expired");
  const data = test ? await rpc<FairPlay>("admin_fair_play", { p_test: test.id, p_section: section }) : null;
  const left = data?.attempts.filter((a) => a.leaves.length > 0) ?? [];
  const fast = tooFast(data?.attempts ?? []);
  const pairs = data ? sameWrongAnswers(data) : [];

  return (
    <>
      <h1 className="page-title">Fair play</h1>
      <p className="mt-1 text-soft">
        Reasons to look closer, not proof. A pop-up, a power cut or two friends who learnt together can also cause them.
      </p>
      <Filters chapters={chapters} section={section} test={test?.id} show={["test"]} allSections />
      {!test || !data ? (
        <p className="card mt-5 p-6 text-soft">There are no tests yet. Import a question file first.</p>
      ) : (
        <>
          <h2 className="mt-6 text-lg font-extrabold">
            Chapter {test.chapter.number}, {test.title}: {data.attempts.length}{" "}
            {data.attempts.length === 1 ? "attempt" : "attempts"}
          </h2>

          <section className="card mt-3 p-5">
            <h3 className="flex items-center gap-2 text-lg font-extrabold">
              <DoorOpen aria-hidden className="size-5 text-violet" /> Left the test ({left.length})
            </h3>
            {left.length === 0 && <p className="mt-2 text-soft">Nobody left this test.</p>}
            {left.map((a) => (
              <details key={a.id} className="border-t border-line py-2 first-of-type:mt-3">
                <summary className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1">
                  <Who a={a} />
                  <span>
                    {a.leaves.filter((l) => l.counted).length} counted, {a.leaves.length} in all
                  </span>
                  {a.end_reason === "left_test" && <span className="chip bg-coral-wash text-coral">Test stopped</span>}
                  <span className="ml-auto text-sm font-bold text-violet">Show times</span>
                </summary>
                <div className="overflow-x-auto">
                  <table className="table mt-2 text-base">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>What happened</th>
                        <th>Away for</th>
                        <th>Counted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {a.leaves.map((l) => {
                        const note = l.reason === "moved" || l.reason === "allowed";
                        return (
                          <tr key={l.left_at + l.reason}>
                            <td className="whitespace-nowrap">{clock(l.left_at)}</td>
                            <td>{REASONS[l.reason]}</td>
                            <td className="whitespace-nowrap">
                              {note ? "" : l.is_back ? long(Math.round(l.away_ms / 1000)) : "Did not come back"}
                            </td>
                            <td>{note ? "" : l.counted ? "Yes" : "No, too short"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
          </section>

          <section className="card mt-4 p-5">
            <h3 className="flex items-center gap-2 text-lg font-extrabold">
              <Copy aria-hidden className="size-5 text-violet" /> Same wrong answers ({pairs.length})
            </h3>
            <p className="mt-1 text-sm text-soft">
              Students within 5 roll numbers who chose the same wrong options far more often than chance.
            </p>
            {pairs.length === 0 && <p className="mt-2 text-soft">No such pair in this test.</p>}
            <ul className="mt-2">
              {pairs.map((p) => (
                <li key={p.a.id + p.b.id} className="border-t border-line py-3">
                  <Who a={p.a} /> and <Who a={p.b} />
                  <p>
                    Same wrong option in {p.same.length} of the {p.bothWrong} questions both got wrong: questions{" "}
                    {p.same.map((x) => x.position).join(", ")} on the Tests page.
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="card mt-4 p-5">
            <h3 className="flex items-center gap-2 text-lg font-extrabold">
              <Timer aria-hidden className="size-5 text-violet" /> Very fast ({fast.length})
            </h3>
            <p className="mt-1 text-sm text-soft">
              Under 5 seconds for each question. A high score may mean the answers were known already; a low score, guessing.
            </p>
            {fast.length === 0 && <p className="mt-2 text-soft">Nobody was that fast.</p>}
            <ul className="mt-2">
              {fast.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-x-4 border-t border-line py-2">
                  <Who a={a} />
                  <span>
                    {Object.keys(a.answers).length} answers in {long(a.seconds!)}, score {a.score} / {a.total}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
