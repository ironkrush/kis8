/** What the database sends. Of each test only the first full try, so repeating a test earns nothing. */
export type RewardEvents = {
  now: string;
  lessons: { chapter: number; at: string }[];
  tests: { chapter: number; pct: number; at: string }[];
  fixed: string[];
  homework: string[];
  /** How many lessons the student has in each chapter. */
  chapter_lessons: Record<string, number>;
};
export type BadgeId = "first_lesson" | "first_test" | "five_tests" | "high_flyer" | "improver" | "chapter" | "fixer" | "on_time" | "regular";
export type Rewards = { stars: number; goal: number; best: number; badges: BadgeId[]; total: number };

export const WEEK_GOAL = 5;
const STRONG = 75;
const IST_MS = 5.5 * 3_600_000;
const WEEK_MS = 7 * 86_400_000;
/** Weeks start on Monday, Indian time. 1 January 1970 was a Thursday. */
export const weekOf = (iso: string) => Math.floor((Date.parse(iso) + IST_MS + 3 * 86_400_000) / WEEK_MS);

export const BADGES: Record<BadgeId, [name: string, how: string]> = {
  first_lesson: ["First lesson", "Finish a lesson"],
  first_test: ["First test", "Finish a whole test"],
  five_tests: ["Test explorer", "Finish 5 different tests"],
  high_flyer: ["High flyer", "Get 75% or more in 3 tests"],
  improver: ["Big improver", "Beat your earlier score in a chapter by 20%"],
  chapter: ["Chapter champion", "Finish every lesson of a chapter and get 75% in one of its tests"],
  fixer: ["Mistake fixer", "Get 10 of your mistakes right"],
  on_time: ["Always on time", "Finish 3 pieces of homework on time"],
  regular: ["Regular learner", "Earn stars in 3 different weeks"],
};

/** Stars: lesson 2, test 1 (2 with 75%), homework on time 1, every 5 mistakes put right 1. */
export function rewards(e: RewardEvents): Rewards {
  const weeks = new Map<number, number>();
  const add = (at: string, n: number) => weeks.set(weekOf(at), (weeks.get(weekOf(at)) ?? 0) + n);
  e.lessons.forEach((l) => add(l.at, 2));
  e.tests.forEach((t) => add(t.at, t.pct >= STRONG ? 2 : 1));
  e.homework.forEach((at) => add(at, 1));
  const fixedIn = new Map<number, number>();
  for (const at of e.fixed) {
    const n = (fixedIn.get(weekOf(at)) ?? 0) + 1;
    fixedIn.set(weekOf(at), n);
    if (n % 5 === 0) add(at, 1);
  }

  const strong = e.tests.filter((t) => t.pct >= STRONG);
  const earned: Record<BadgeId, boolean> = {
    first_lesson: e.lessons.length > 0,
    first_test: e.tests.length > 0,
    five_tests: e.tests.length >= 5,
    high_flyer: strong.length >= 3,
    // Tests come in the order they were taken.
    improver: e.tests.some((t, i) => e.tests.slice(0, i).some((x) => x.chapter === t.chapter && t.pct >= x.pct + 20)),
    chapter: strong.some((t) => {
      const all = e.chapter_lessons[t.chapter] ?? 0;
      return all > 0 && e.lessons.filter((l) => l.chapter === t.chapter).length >= all;
    }),
    fixer: e.fixed.length >= 10,
    on_time: e.homework.length >= 3,
    regular: weeks.size >= 3,
  };
  return {
    stars: weeks.get(weekOf(e.now)) ?? 0,
    goal: WEEK_GOAL,
    best: Math.max(0, ...weeks.values()),
    badges: (Object.keys(BADGES) as BadgeId[]).filter((b) => earned[b]),
    total: [...weeks.values()].reduce((a, b) => a + b, 0),
  };
}
