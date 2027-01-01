import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { PrintButton } from "@/components/admin/print-button";
import { Logo } from "@/components/brand";
import { asSection, requireAdmin } from "@/lib/admin";
import { type Report, summary } from "@/lib/report";
import { BADGES, rewards } from "@/lib/rewards";
import { rpc } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Report for parents" };

function Sheet({ r, date }: { r: Report; date: string }) {
  const s = summary(r);
  const won = rewards(r.rewards);
  const facts = [
    ["Class test average", s.average === null ? "No test yet" : `${s.average}%`],
    ["Class tests finished", String(s.tests)],
    ["Lessons finished", `${s.lessons_done} of ${s.lessons}`],
    ["Homework on time", r.homework.due ? `${r.homework.on_time} of ${r.homework.due}` : "None set"],
  ];
  return (
    <article className="card mt-5 break-after-page p-6 last:break-after-auto sm:p-8 print:mt-0 print:rounded-none print:border-0 print:p-0 print:shadow-none" data-testid="report">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-brand pb-4">
        <div>
          <h2 className="text-2xl font-black">{r.name}</h2>
          <p>
            Class 8-{r.section}, roll number {r.roll_no}
          </p>
        </div>
        <div className="text-right text-sm text-soft">
          <Logo />
          <p>Computer and AI, Class 8</p>
          <p>{date}</p>
        </div>
      </header>
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line p-3">
            <dt className="text-sm text-soft">{label}</dt>
            <dd className="text-xl font-black">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 overflow-x-auto">
        <table className="table text-base">
          <thead>
            <tr>
              <th>Chapter</th>
              <th>Lessons finished</th>
              <th>Class tests</th>
              <th>Average</th>
              <th>Home practice</th>
            </tr>
          </thead>
          <tbody>
            {r.chapters.map((c) => (
              <tr key={c.number}>
                <td>
                  <strong>{c.number}.</strong> {c.title}
                </td>
                <td>{c.lessons ? `${c.lessons_done} of ${c.lessons}` : ""}</td>
                <td>
                  {c.tests}
                  {c.unfinished > 0 && ` (${c.unfinished} unfinished)`}
                </td>
                <td className="font-bold">{c.average === null ? "" : `${c.average}%`}</td>
                <td>{c.practice || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 print:grid-cols-2">
        <section>
          <h3 className="font-extrabold">Going well</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {s.going_well.map((t) => (
              <li key={t}>{t}</li>
            ))}
            {won.badges.length > 0 && <li>Badges earned: {won.badges.map((b) => BADGES[b][0]).join(", ")}.</li>}
            {s.going_well.length + won.badges.length === 0 && <li>Just getting started.</li>}
          </ul>
        </section>
        <section>
          <h3 className="font-extrabold">What to do next</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {s.next.map((t) => (
              <li key={t}>{t}</li>
            ))}
            {s.next.length === 0 && <li>Keep going like this.</li>}
          </ul>
        </section>
      </div>
      {r.revise.length > 0 && (
        <section className="mt-5">
          <h3 className="font-extrabold">Questions to look at again</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {r.revise.map((q) => (
              <li key={q}>
                <span className="line-clamp-2">{q}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="mt-10 grid grid-cols-2 gap-10 text-sm text-soft">
        <p className="border-t border-soft pt-1">Teacher&apos;s remark and signature</p>
        <p className="border-t border-soft pt-1">Parent&apos;s signature</p>
      </footer>
    </article>
  );
}

export default async function ReportPage({ searchParams }: PageProps<"/admin/report">) {
  await requireAdmin();
  const q = await searchParams;
  const student = z.uuid().safeParse(q.student).data ?? null;
  const section = asSection(q.section) ?? "A";
  await rpc("finalise_expired");
  const reports = await rpc<Report[]>("admin_reports", { p_section: student ? null : section, p_student: student });
  const date = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" });
  return (
    <>
      <div className="no-print">
        <Link href={student ? `/admin/marks/${student}` : `/admin/marks?section=${section}`} className="link">
          <ArrowLeft aria-hidden className="size-4" /> Back to marks
        </Link>
        <h1 className="page-title">{student ? "Report for parents" : `Reports for the parents of 8-${section}`}</h1>
        <p className="mt-1 text-soft">One page for each student. Nothing about other students or about cheating is in it.</p>
        {reports.length > 0 && <PrintButton label={`Print ${reports.length} ${reports.length === 1 ? "page" : "pages"}`} />}
        {reports.length === 0 && <p className="card mt-5 p-6 text-soft">There are no students here.</p>}
      </div>
      {reports.map((r) => (
        <Sheet key={r.id} r={r} date={date} />
      ))}
    </>
  );
}
