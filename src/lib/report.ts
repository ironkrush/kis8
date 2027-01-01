import type { RewardEvents } from "@/lib/rewards";

export type Report = {
  id: string;
  name: string;
  section: string;
  roll_no: number;
  chapters: {
    number: number;
    title: string;
    lessons: number;
    lessons_done: number;
    tests: number;
    average: number | null;
    practice: number;
    unfinished: number;
  }[];
  homework: { due: number; on_time: number; late: number };
  revise: string[];
  rewards: RewardEvents;
};

const WEAK = 60;

/** Plain sentences for a parent. Facts only, and always something the student can do next. */
export function summary(r: Report) {
  const tested = r.chapters.filter((c) => c.average !== null);
  const tests = tested.reduce((n, c) => n + c.tests, 0);
  const average = tests ? Math.round(tested.reduce((n, c) => n + c.average! * c.tests, 0) / tests) : null;
  const names = (list: Report["chapters"]) => list.map((c) => `Chapter ${c.number} (${c.title})`).join(", ");
  const strong = tested.filter((c) => c.average! >= 75);
  const weak = tested.filter((c) => c.average! < WEAK);
  const unread = r.chapters.filter((c) => c.lessons > c.lessons_done);
  const unfinished = r.chapters.reduce((n, c) => n + c.unfinished, 0);
  return {
    tests,
    average,
    lessons: r.chapters.reduce((n, c) => n + c.lessons, 0),
    lessons_done: r.chapters.reduce((n, c) => n + c.lessons_done, 0),
    going_well: [
      strong.length > 0 && `Strong in ${names(strong)}.`,
      r.homework.on_time > 0 && `Homework done on time: ${r.homework.on_time} of ${r.homework.due}.`,
    ].filter((s) => s !== false),
    next: [
      weak.length > 0 && `Revise ${names(weak)}: the average there is below ${WEAK}%.`,
      unfinished > 0 && `${unfinished === 1 ? "One test was" : `${unfinished} tests were`} started but not finished.`,
      tests === 0 && "No class test finished yet.",
      unread.length > 0 && `Finish the lessons of ${unread.map((c) => `Chapter ${c.number}`).join(", ")}.`,
    ].filter((s) => s !== false),
  };
}
