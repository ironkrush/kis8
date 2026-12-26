"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bars } from "@/components/admin/bars";
import { browserClient } from "@/lib/supabase/browser";

type Person = { id: string; name: string; section: string; roll_no: number; chapter_number: number; title: string };
export type DashboardData = {
  live: (Person & { answered: number; total: number; remaining_ms: number })[];
  recent: (Person & { student_id: string; score: number; total: number; status: string; submitted_at: string })[];
  strength: number;
  attempted: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  by_section: { label: string; pct: number; n: number }[];
  by_chapter: { label: string; pct: number; n: number }[];
};

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const left = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const pct = (n: number | null) => (n === null ? "None yet" : `${n}%`);

export function Dashboard({ initial, query }: { initial: DashboardData; query: string }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch(`/api/admin/dashboard?${query}`, { cache: "no-store" });
        if (res.status === 401) return router.replace("/admin/login");
        if (!res.ok) throw new Error();
        const next = (await res.json()) as DashboardData;
        if (!stopped) {
          setData(next);
          setOffline(false);
        }
      } catch {
        if (!stopped) setOffline(true);
      } finally {
        busy = false;
      }
    };
    // A start or submit shows at once. Answer counts and clocks refresh every 5 seconds.
    const client = browserClient();
    const channel = client
      .channel("attempts")
      .on("postgres_changes", { event: "*", schema: "public", table: "attempts" }, () => {
        clearTimeout(soon);
        soon = setTimeout(refresh, 300); // a whole class starting together causes one refresh, not 40
      })
      .subscribe();
    const poll = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearInterval(poll);
      clearTimeout(soon);
      document.removeEventListener("visibilitychange", refresh);
      void client.removeChannel(channel);
    };
  }, [query, router]);

  const tiles = [
    ["Students who attempted", `${data.attempted} of ${data.strength}`],
    ["Average", pct(data.average)],
    ["Highest", pct(data.highest)],
    ["Lowest", pct(data.lowest)],
  ];

  return (
    <>
      {offline && <p className="alert mt-4">Live updates stopped. Check the internet. Trying again.</p>}
      <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-md border-2 border-line px-4 py-3">
            <dt className="text-sm text-soft">{label}</dt>
            <dd className="text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold">Taking a test now ({data.live.length})</h2>
          {data.live.length === 0 ? (
            <p className="mt-2 text-soft">Nobody right now. Students appear here when they start.</p>
          ) : (
            <div className="mt-2 max-h-112 overflow-auto">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-paper text-sm text-soft">
                  <tr>
                    <th className="py-2 pr-3">Student</th>
                    <th className="pr-3">Test</th>
                    <th className="pr-3">Answered</th>
                    <th>Time left</th>
                  </tr>
                </thead>
                <tbody>
                  {data.live.map((a) => (
                    <tr key={a.id} className="border-t border-line">
                      <td className="py-2 pr-3">
                        8-{a.section} {a.roll_no}. {a.name}
                      </td>
                      <td className="pr-3">
                        Ch {a.chapter_number}, {a.title}
                      </td>
                      <td className="pr-3 tabular-nums">
                        {a.answered} / {a.total}
                      </td>
                      <td className="tabular-nums">{left(a.remaining_ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section>
          <h2 className="text-lg font-semibold">Just submitted</h2>
          {data.recent.length === 0 ? (
            <p className="mt-2 text-soft">No submitted tests for this view yet.</p>
          ) : (
            <ul className="mt-2 max-h-112 overflow-auto">
              {data.recent.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 border-t border-line py-2">
                  <span>
                    <Link href={`/admin/marks/${a.student_id}`} className="font-semibold underline underline-offset-4">
                      8-{a.section} {a.roll_no}. {a.name}
                    </Link>
                    <span className="block text-sm text-soft">
                      Ch {a.chapter_number}, {a.title}, {time(a.submitted_at)}
                      {a.status === "auto_submitted" && ", time ran out"}
                    </span>
                  </span>
                  <strong className="tabular-nums">
                    {a.score} / {a.total}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Bars title="Average score by section" rows={data.by_section} />
        <Bars title="Average score by chapter" rows={data.by_chapter} />
      </div>
      <p className="mt-6 text-sm text-soft">Averages use each student&apos;s best score in each test.</p>
    </>
  );
}
