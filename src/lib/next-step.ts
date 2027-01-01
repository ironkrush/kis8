import { homeworkState, type StudentHomework } from "@/lib/homework";
import type { HomeChapter, HomeLesson, HomeTest } from "@/lib/types";

export type Step = {
  kind: "test" | "lesson" | "mistakes";
  href: string;
  /** Why this is the next thing to do. */
  why: string;
  title: string;
  detail: string;
};

export const running = (t: HomeTest) => t.attempts.find((a) => a.status === "in_progress");
export const canStart = (t: HomeTest) => !running(t) && t.is_open && t.attempts_left > 0;
/** A full try, in class or at home. An unfinished test still has to be done. */
export const isDone = (t: HomeTest) => t.attempts.some((a) => a.status !== "in_progress" && !a.unfinished);

const MOST = 0.65;

/**
 * The one thing a student should do now. In order: a running test, homework, the lesson that was
 * started, a test of that chapter, the rest of that chapter, mistakes, and then the other chapters.
 */
export function nextStep({
  chapters,
  lessons,
  homework,
  mistakes,
  now,
}: {
  chapters: HomeChapter[];
  lessons: HomeLesson[];
  homework: StudentHomework[];
  mistakes: number;
  now: number;
}): Step | null {
  const tests = chapters.flatMap((c) => c.tests.map((t) => ({ ...t, chapter: c.number })));
  const testStep = (t: (typeof tests)[number], why: string): Step => ({
    kind: "test",
    href: `/test/${t.id}`,
    why,
    title: `Chapter ${t.chapter}, ${t.title}`,
    detail: `${t.question_count} questions, ${t.duration_minutes} minutes${t.mode === "practice" ? ", home practice" : ""}`,
  });
  const lessonStep = (l: HomeLesson, why: string): Step => ({
    kind: "lesson",
    href: `/lesson/${l.id}`,
    why,
    title: l.title,
    detail: l.opened_at ? `Continue: ${l.label ?? "from the start"}` : `Chapter ${l.chapter_number}`,
  });

  const now_in = tests.find(running);
  if (now_in) return { ...testStep(now_in, "Your test is still running"), href: `/attempt/${running(now_in)!.id}` };

  for (const h of homework) {
    if (h.done_at) continue;
    const why = homeworkState(h, now) === "overdue" ? "Homework, past its time" : "Your homework";
    const lesson = lessons.find((l) => l.id === h.lesson_id);
    if (lesson) return lessonStep(lesson, why);
    const test = tests.find((t) => t.id === h.test_id);
    if (test && canStart(test)) return testStep(test, why);
  }

  const last = [...lessons].filter((l) => l.opened_at).sort((a, b) => Date.parse(b.opened_at!) - Date.parse(a.opened_at!))[0];
  const todo = (chapter: number) => tests.filter((t) => t.chapter === chapter && canStart(t) && !isDone(t));
  if (last && !last.done) {
    // Many students stop just before the end of a lesson. They should not be held there.
    const test = last.total > 0 && last.seen / last.total >= MOST ? todo(last.chapter_number)[0] : undefined;
    return test && !tests.some((t) => t.chapter === last.chapter_number && isDone(t))
      ? testStep(test, "You have seen most of the lesson. Try its test")
      : lessonStep(last, "Finish this lesson");
  }

  const unread = (chapter: number) => lessons.find((l) => l.chapter_number === chapter && !l.done);
  const numbers = [...new Set([...chapters.map((c) => c.number), ...lessons.map((l) => l.chapter_number)])].sort((a, b) => a - b);
  // Without a lesson so far, carry on in the last chapter with a test.
  const here = last?.chapter_number ?? tests.findLast(isDone)?.chapter;
  if (here !== undefined) {
    const test = todo(here)[0];
    const fresh = !tests.some((t) => t.chapter === here && isDone(t));
    if (test && fresh) return testStep(test, "Lesson finished. Now take its test");
    const lesson = unread(here);
    if (lesson) return lessonStep(lesson, "Learn the rest of this chapter");
    if (test) return testStep(test, "Ready for the next test");
  }
  if (mistakes > 0)
    return {
      kind: "mistakes",
      href: "/practice",
      why: "Learn from your mistakes",
      title: "Practise your mistakes",
      detail: `${mistakes} ${mistakes === 1 ? "question" : "questions"} to get right`,
    };
  const others = [...numbers.filter((n) => n > (here ?? 0)), ...numbers.filter((n) => n < (here ?? 0))];
  for (const n of others) {
    const lesson = unread(n);
    if (lesson) return lessonStep(lesson, here === undefined ? "Start here" : "Start the next chapter");
    const test = todo(n)[0];
    if (test) return testStep(test, here === undefined ? "Start here" : "Ready for the next test");
  }
  return null;
}
