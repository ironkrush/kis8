import { type AnswerSheet, sameWrongAnswers } from "@/lib/fair-play";

export type ActivityRow = {
  id: string;
  name: string;
  section: string;
  roll_no: number;
  active: boolean;
  wrong_pin: boolean;
  seen_at: string | null;
  last_at: string | null;
  lessons: number;
  lessons_done: number;
  tests: number;
  average: number | null;
  /** Home practice tests done. Never part of the average. */
  practice: number;
  /** Tests with only an unfinished attempt, and how many of them the student cannot start again. */
  unfinished: number;
  needs_chance: number;
  now_in: string | null;
  stopped: number;
  left_twice: number;
  fast: number;
};
export type Activity = { now: string; mark: string; students: ActivityRow[] };
/** For each student: who chose the same wrong answers, and in how many tests. */
export type Partners = Record<string, { roll_no: number; tests: number }[]>;

export const GOOD = 75;
export const LOW = 40;
export const QUIET_DAYS = 7;
const ONLINE_MS = 2 * 60_000;

export type Level = "new" | "learning" | "low" | "middle" | "good" | "blocked";
export type StudentState = ActivityRow & {
  level: Level;
  online: boolean;
  quiet: boolean;
  /** Everything that could point to cheating. */
  reasons: string[];
  /** True only for a strong sign, or for two weaker ones. */
  check: boolean;
};

const times = (n: number) => (n === 1 ? "" : ` in ${n} tests`);

export function studentState(s: ActivityRow, now: number, partners: Partners): StudentState {
  const level: Level = !s.active
    ? "blocked"
    : s.average !== null
      ? s.average >= GOOD ? "good" : s.average >= LOW ? "middle" : "low"
      : s.lessons || s.now_in || s.practice || s.unfinished ? "learning" : "new";
  const same = partners[s.id] ?? [];
  // One very fast test or one match with a neighbour can be chance, so each counts half. In simulated
  // honest classes, matching the same neighbour twice still happened about once a term; three times hardly ever.
  const matches = same.some((p) => p.tests >= 3) ? 2 : Math.min(1, same.length);
  const signs = 2 * s.stopped + 2 * s.left_twice + s.fast + matches;
  const ago = s.last_at ? now - Date.parse(s.last_at) : null;
  return {
    ...s,
    level,
    online: s.active && (s.now_in !== null || (s.seen_at !== null && now - Date.parse(s.seen_at) < ONLINE_MS)),
    quiet: s.active && level !== "new" && ago !== null && ago > QUIET_DAYS * 86_400_000,
    check: signs >= 2,
    reasons: [
      s.stopped > 0 && `Test stopped for leaving it 3 times${times(s.stopped)}`,
      s.left_twice > 0 && `Left a test twice${times(s.left_twice)}`,
      s.fast > 0 && `Answered too fast to read${times(s.fast)}`,
      ...same.map((p) => `Same wrong answers as roll ${p.roll_no}${times(p.tests)}`),
    ].filter((r) => r !== false),
  };
}

export function findPartners(sheets: AnswerSheet[]): Partners {
  const found: Partners = {};
  const add = (id: string, roll_no: number) => {
    const list = (found[id] ??= []);
    const known = list.find((p) => p.roll_no === roll_no);
    if (known) known.tests++;
    else list.push({ roll_no, tests: 1 });
  };
  for (const { a, b } of sheets.flatMap((sheet) => sameWrongAnswers(sheet))) {
    add(a.student_id, b.roll_no);
    add(b.student_id, a.roll_no);
  }
  return found;
}

export function timeAgo(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}
