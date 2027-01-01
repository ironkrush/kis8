"use client";
import { Ban, BookOpen, Check, CircleDashed, CircleCheckBig, Flag, Hourglass, LifeBuoy, type LucideIcon, Moon, Radio, TrendingUp, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { type Reply, secondChance, setBlocked } from "@/app/admin/actions";
import { ActionButton, ReplyNote } from "@/components/admin/action-button";
import { Confirm } from "@/components/admin/confirm";
import { useLive } from "@/components/admin/use-live";
import { type Activity, GOOD, type Level, LOW, type Partners, QUIET_DAYS, type StudentState, studentState, timeAgo } from "@/lib/activity";

/** Colour, icon and word always go together, so nobody has to rely on the colour alone. */
const LEVELS: Record<Level, { word: string; hint: string; icon: LucideIcon; card: string; chip: string }> = {
  new: { word: "Not started", hint: "No lesson and no test opened", icon: CircleDashed, card: "border-l-[#8d86a8] bg-[#f1eff6]", chip: "bg-[#625b7d] text-white" },
  low: { word: "Needs help", hint: `Average below ${LOW}%`, icon: LifeBuoy, card: "border-l-coral bg-coral-wash", chip: "bg-coral text-white" },
  middle: { word: "Average", hint: `Average ${LOW} to ${GOOD - 1}%`, icon: TrendingUp, card: "border-l-sun bg-amber-wash", chip: "bg-sun text-ink" },
  good: { word: "Doing well", hint: `Average ${GOOD}% or more`, icon: CircleCheckBig, card: "border-l-leaf bg-leaf-wash", chip: "bg-leaf text-white" },
  learning: { word: "Learning", hint: "Started, no class test finished yet", icon: BookOpen, card: "border-l-sky bg-[#ebeeff]", chip: "bg-sky text-white" },
  blocked: { word: "Blocked", hint: "Cannot log in", icon: Ban, card: "border-l-ink border-dashed bg-paper opacity-75", chip: "bg-paper text-ink border border-ink" },
};
type Group = Level | "all" | "online" | "check" | "quiet" | "unfinished";
const GROUPS: [Group, string, string, LucideIcon, string][] = [
  ["all", "Everyone", "All students", UsersRound, "bg-violet text-white"],
  ["online", "Online now", "Here in the last 2 minutes", Radio, "bg-leaf-wash text-leaf"],
  ["check", "Check for cheating", "Strong or repeated signs", Flag, "bg-ink text-white"],
  ...(["good", "middle", "low", "learning", "new"] as const).map((l): [Group, string, string, LucideIcon, string] => [l, LEVELS[l].word, LEVELS[l].hint, LEVELS[l].icon, LEVELS[l].chip]),
  ["unfinished", "Unfinished test", "Less than half answered", Hourglass, "bg-amber-wash text-amber"],
  ["quiet", "Gone quiet", `Nothing for ${QUIET_DAYS} days`, Moon, "bg-violet-wash text-violet"],
  ["blocked", LEVELS.blocked.word, LEVELS.blocked.hint, LEVELS.blocked.icon, LEVELS.blocked.chip],
];
const inGroup = (s: StudentState, g: Group) =>
  g === "all" || (g === "online" ? s.online : g === "check" ? s.check : g === "quiet" ? s.quiet : g === "unfinished" ? s.unfinished > 0 : s.level === g);

const SORTS = {
  roll: ["Roll number", (a: StudentState, b: StudentState) => a.section.localeCompare(b.section) || a.roll_no - b.roll_no],
  low: ["Lowest average first", (a: StudentState, b: StudentState) => (a.average ?? 101) - (b.average ?? 101)],
  high: ["Highest average first", (a: StudentState, b: StudentState) => (b.average ?? -1) - (a.average ?? -1)],
  away: ["Longest away first", (a: StudentState, b: StudentState) => (a.last_at ?? "").localeCompare(b.last_at ?? "")],
} as const;
const PAIRS_EVERY_MS = 5 * 60_000;
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function StudentCard({ s, now, picked, pick }: { s: StudentState; now: number; picked: boolean; pick: (on: boolean) => void }) {
  const look = LEVELS[s.level];
  const Icon = look.icon;
  const last = s.last_at ? timeAgo(s.last_at, now) : null;
  return (
    <li
      data-testid="student"
      data-level={s.level}
      className={`relative rounded-2xl border border-l-8 border-line p-3 ${look.card} ${s.check ? "ring-2 ring-ink" : ""} ${picked ? "outline-3 outline-violet" : ""}`}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={picked}
          onChange={(e) => pick(e.target.checked)}
          aria-label={`Select 8-${s.section} ${s.roll_no}. ${s.name}`}
          className="mt-1 size-5 shrink-0 accent-violet"
        />
        <div className="min-w-0 flex-1 leading-snug">
          <Link href={`/admin/marks/${s.id}`} prefetch={false} className="font-extrabold hover:text-violet hover:underline">
            {s.roll_no}. {s.name}
          </Link>
          <p className="text-sm text-soft">
            8-{s.section}
            {s.online ? (
              <span className="ml-2 inline-flex items-center gap-1 font-bold text-leaf">
                <span aria-hidden className="live-dot size-2 rounded-full bg-leaf" /> {s.now_in ? `In a test: ${s.now_in}` : "Online now"}
              </span>
            ) : (
              s.level !== "new" && last && `, last active ${last}`
            )}
          </p>
        </div>
        {s.average !== null && <strong className="text-2xl font-black tabular-nums">{s.average}%</strong>}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
        <span className={`chip ${look.chip}`}>
          <Icon aria-hidden className="size-3.5" /> {look.word}
        </span>
        {s.quiet && (
          <span className="chip bg-violet-wash text-violet">
            <Moon aria-hidden className="size-3.5" /> Gone quiet
          </span>
        )}
        <span>
          {s.lessons > 0 || s.tests > 0 || s.practice > 0 || s.unfinished > 0
            ? [count(s.tests, "test"), s.practice > 0 && count(s.practice, "practice test"), `${count(s.lessons, "lesson")} opened`].filter(Boolean).join(", ")
            : s.seen_at
              ? `Logged in ${timeAgo(s.seen_at, now)}, but opened nothing`
              : s.wrong_pin
                ? "Tried to log in with a wrong PIN"
                : s.now_in
                  ? ""
                  : "No activity"}
        </span>
      </p>
      {s.unfinished > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="chip bg-amber-wash text-amber ring-1 ring-amber/40">
            <Hourglass aria-hidden className="size-3.5" /> {count(s.unfinished, "unfinished test")}
          </span>
          {s.needs_chance > 0 ? (
            <ActionButton className="btn-small bg-paper" action={secondChance.bind(null, s.id)}>
              Give a second chance
            </ActionButton>
          ) : (
            <span>Can start again</span>
          )}
        </div>
      )}
      {s.reasons.length > 0 && (
        <div className="mt-2 text-sm">
          {s.check && (
            <span className="chip bg-ink text-white">
              <Flag aria-hidden className="size-3.5" /> Check for cheating
            </span>
          )}
          <ul className="mt-1 list-disc pl-5">
            {s.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

export function ActivityBoard({ initial, partners }: { initial: Activity; partners: Partners }) {
  const router = useRouter();
  const { data, setData, offline } = useLive(
    initial,
    (current) => `/api/admin/activity?mark=${current.mark}`,
    (next: Omit<Activity, "students"> & { students: Activity["students"] | null }, current) => ({ ...next, students: next.students ?? current.students }),
  );
  const [section, setSection] = useState("");
  const [group, setGroup] = useState<Group>("all");
  const [sort, setSort] = useState<keyof typeof SORTS>("roll");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState<"block" | "unblock" | null>(null);
  const [reply, setReply] = useState<Reply>({});
  const [pending, start] = useTransition();

  // Comparing all answers is heavy work, so it is done again only after more tests are finished.
  const finished = data.students.reduce((n, s) => n + s.tests, 0);
  const compared = useRef({ finished, at: 0 });
  useEffect(() => {
    if (compared.current.finished === finished || Date.now() - compared.current.at < PAIRS_EVERY_MS) return;
    compared.current = { finished, at: Date.now() };
    router.refresh();
  }, [finished, data.now, router]);

  const now = Date.parse(data.now);
  const people = data.students.map((s) => studentState(s, now, partners)).filter((s) => !section || s.section === section);
  const shown = people.filter((s) => inGroup(s, group)).sort(SORTS[sort][1]);
  const chosen = data.students.filter((s) => picked.has(s.id));
  const toBlock = chosen.filter((s) => s.active);
  const toUnblock = chosen.filter((s) => !s.active);
  const pick = (ids: string[], on: boolean) =>
    setPicked((old) => {
      const next = new Set(old);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });
  const allPicked = shown.length > 0 && shown.every((s) => picked.has(s.id));
  const names = (list: typeof chosen) =>
    list.slice(0, 6).map((s) => `8-${s.section} ${s.roll_no} ${s.name}`).join(", ") + (list.length > 6 ? ` and ${list.length - 6} more` : "");
  // Someone may open their first lesson between loading this page and pressing the button.
  const onlyIdle = group === "new";
  const apply = (blocked: boolean) =>
    start(async () => {
      const list = blocked ? toBlock : toUnblock;
      const answer = await setBlocked(list.map((s) => s.id), blocked, blocked && onlyIdle);
      setReply(answer);
      if (answer.error) return;
      setPicked(new Set());
      const res = await fetch("/api/admin/activity", { cache: "no-store" });
      if (res.ok) setData((await res.json()) as Activity);
    });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Student activity</h1>
          <p className="mt-1 flex items-center gap-2 text-soft">
            <span aria-hidden className={`size-2.5 rounded-full ${offline ? "bg-coral" : "live-dot bg-leaf"}`} />
            {offline ? "Live updates stopped. Check the internet. Trying again." : "Live. This page updates by itself every 5 seconds."}
          </p>
        </div>
        <div role="group" aria-label="Section" className="flex gap-1 rounded-2xl border border-line bg-paper p-1">
          {["", "A", "B", "C"].map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === section}
              onClick={() => setSection(s)}
              className={`min-h-11 rounded-xl px-4 font-extrabold ${s === section ? "bg-violet text-white" : "text-soft hover:bg-violet-wash"}`}
            >
              {s ? `8-${s}` : "All"}
            </button>
          ))}
        </div>
      </div>

      <div role="group" aria-label="Show" className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
        {GROUPS.map(([key, word, hint, Icon, look]) => (
          <button
            key={key}
            type="button"
            aria-pressed={group === key}
            onClick={() => setGroup(key)}
            className={`card flex items-center gap-3 p-3 text-left hover:border-violet ${group === key ? "border-violet outline-2 outline-violet" : ""}`}
          >
            <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${look}`}>
              <Icon className="size-5" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block text-xl font-black tabular-nums">{people.filter((s) => inGroup(s, key)).length}</span>
              <span className="block font-bold">{word}</span>
              <span className="block text-xs text-soft">{hint}</span>
            </span>
          </button>
        ))}
      </div>

      {group === "check" && (
        <p className="mt-4 rounded-xl bg-amber-wash px-4 py-3">
          These are reasons to look closer, not proof. A power cut or a pop-up can also cause them. See the details on the{" "}
          <Link href="/admin/fair-play" className="font-bold text-violet underline">
            Fair play
          </Link>{" "}
          page and talk to the student before you block anyone.
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn" disabled={shown.length === 0} onClick={() => pick(shown.map((s) => s.id), !allPicked)}>
          <Check aria-hidden className="size-4" /> {allPicked ? "Select none" : `Select all ${shown.length} shown`}
        </button>
        <ReplyNote reply={reply} />
        <label className="flex items-center gap-2">
          <span className="text-sm font-bold">Order</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} className="field">
            {Object.entries(SORTS).map(([key, [label]]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {shown.length === 0 && <p className="card mt-3 p-6 text-soft">Nobody in this group.</p>}
      <ul className="mt-3 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((s) => (
          <StudentCard key={s.id} s={s} now={now} picked={picked.has(s.id)} pick={(on) => pick([s.id], on)} />
        ))}
      </ul>

      {chosen.length > 0 && (
        <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-ink p-3 pl-5 text-white shadow-lift">
          <strong className="mr-auto">{chosen.length} selected</strong>
          {toBlock.length > 0 && (
            <button type="button" className="btn btn-danger" disabled={pending} onClick={() => setAsking("block")}>
              <Ban aria-hidden className="size-4" /> Block {toBlock.length}
            </button>
          )}
          {toUnblock.length > 0 && (
            <button type="button" className="btn" disabled={pending} onClick={() => setAsking("unblock")}>
              <Check aria-hidden className="size-4" /> Unblock {toUnblock.length}
            </button>
          )}
          <button type="button" className="btn" onClick={() => setPicked(new Set())}>
            <X aria-hidden className="size-4" /> Clear
          </button>
        </div>
      )}
      {asking && (
        <Confirm
          question={
            asking === "block"
              ? `Block ${count(toBlock.length, "student")}: ${names(toBlock)}? They are logged out now and cannot open lessons or tests. Their marks are kept, and you can unblock them at any time.`
              : `Unblock ${count(toUnblock.length, "student")}: ${names(toUnblock)}? They can log in again with the same PIN.`
          }
          onYes={() => apply(asking === "block")}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}
