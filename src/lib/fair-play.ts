import type { Option } from "@/lib/types";

type Leave = { reason: string; left_at: string; away_ms: number; is_back: boolean; counted: boolean };
export type PlayAttempt = {
  id: string;
  student_id: string;
  name: string;
  section: string;
  roll_no: number;
  attempt_no: number;
  status: string;
  end_reason: string | null;
  score: number | null;
  total: number | null;
  seconds: number | null;
  answers: Record<string, string>;
  leaves: Leave[];
};
type PlayQuestion = { id: string; position: number; prompt: string; correct: string; options: Option[] };
export type FairPlay = { questions: PlayQuestion[]; attempts: PlayAttempt[] };
/** What comparing needs. The Activity page sends no more than this. */
type SheetQuestion = Pick<PlayQuestion, "id" | "correct"> & { options: { id: string }[] };
type SheetAttempt = Pick<PlayAttempt, "student_id" | "section" | "roll_no" | "attempt_no" | "status" | "answers">;
export type AnswerSheet = { questions: SheetQuestion[]; attempts: SheetAttempt[] };
export type Pair<Q = PlayQuestion, A = PlayAttempt> = { a: A; b: A; same: Q[]; bothWrong: number };

const NEAR_ROLLS = 5;
const MIN_SAME = 4;
/** About 180 pairs are compared in a class of 38, so an honest pair comes up at most about once in two tests. */
const CHANCE = 0.01;
const FAST_SECONDS = 5;

/** Answered too quickly to have read the questions: under 5 seconds each on average. */
export function tooFast(attempts: PlayAttempt[]) {
  return attempts.filter((a) => {
    const answered = Object.keys(a.answers).length;
    return a.status !== "in_progress" && a.seconds !== null && answered >= 5 && a.seconds < answered * FAST_SECONDS;
  });
}

/**
 * Pairs with nearby rolls who chose the same wrong options much more often than classmates would by
 * chance. A wrong option that many students fall for says little, so each question is weighed by
 * what the rest of the section chose. True or false questions are left out: there is only one wrong
 * option to share.
 */
export function sameWrongAnswers<Q extends SheetQuestion, A extends SheetAttempt>({ questions, attempts }: { questions: Q[]; attempts: A[] }): Pair<Q, A>[] {
  const done = attempts.filter((a) => a.status !== "in_progress" && a.attempt_no === 1);
  const useful = questions.filter((q) => q.options.length > 2);
  const wrong = (a: A, q: Q) => (a.answers[q.id] === q.correct ? undefined : a.answers[q.id]);
  const pairs: Pair<Q, A>[] = [];
  done.forEach((a, i) => {
    for (const b of done.slice(i + 1)) {
      if (a.section !== b.section || Math.abs(a.roll_no - b.roll_no) > NEAR_ROLLS) continue;
      const others = done.filter((x) => x.section === a.section && x !== a && x !== b);
      const same: Q[] = [];
      let bothWrong = 0;
      let odds = [1]; // odds[n]: how likely it is to share n wrong options by chance
      for (const q of useful) {
        const [wa, wb] = [wrong(a, q), wrong(b, q)];
        if (!wa || !wb) continue;
        bothWrong++;
        if (wa === wb) same.push(q);
        // The chance that two students who are both wrong here pick the same option. One is added
        // to each count, so that a small class does not give a chance of 0 or 1.
        const counts = q.options.filter((o) => o.id !== q.correct).map((o) => 1 + others.filter((x) => x.answers[q.id] === o.id).length);
        const sum = counts.reduce((x, y) => x + y, 0);
        const chance = counts.reduce((x, c) => x + (c / sum) ** 2, 0);
        odds = [...odds, 0].map((x, n) => x * (1 - chance) + (n ? odds[n - 1] * chance : 0));
      }
      const luck = odds.slice(same.length).reduce((x, y) => x + y, 0);
      if (same.length >= MIN_SAME && luck <= CHANCE)
        pairs.push({ a, b, same, bothWrong });
    }
  });
  return pairs.sort((x, y) => y.same.length - x.same.length);
}

export const REASONS: Record<string, string> = {
  tab: "Another tab, or minimised",
  window: "Another window or app",
  fullscreen: "Left full screen",
  closed: "Closed or reloaded the page",
  moved: "Opened in another tab or computer",
  allowed: "You cleared the warnings",
};
