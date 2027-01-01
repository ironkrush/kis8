import { describe, expect, it } from "vitest";
import { dueText, fromBox, homeworkState, type StudentHomework, tomorrowEvening } from "../src/lib/homework";
import { nextStep } from "../src/lib/next-step";
import { openFor } from "../src/lib/open-for";
import { newPace } from "../src/lib/pace";
import { type Report, summary } from "../src/lib/report";
import { type RewardEvents, rewards, weekOf } from "../src/lib/rewards";
import type { HomeLesson, HomeTest } from "../src/lib/types";

const NOW = Date.parse("2027-01-01T10:00:00Z"); // Friday, 3:30 pm in India
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

const test = (n: number, over: Partial<HomeTest> = {}): HomeTest => ({
  id: `t${n}`, number: n, title: `Test ${n}`, level: "easy", duration_minutes: 15, question_count: 15,
  is_open: true, mode: "class", closes_at: null, attempts_left: 1, class_left: 1, attempts: [], ...over,
});
const tried = (over: object = {}) => ({ attempts_left: 0, attempts: [{ id: "a", status: "submitted" as const, score: 9, total: 15, counts: true, unfinished: false, ...over }] });
const lesson = (id: string, chapter: number, over: Partial<HomeLesson> = {}): HomeLesson => ({
  id, title: `Lesson ${id}`, chapter_number: chapter, chapter_title: "C", seen: 0, total: 0, label: null, done: false, opened_at: null, ...over,
});
const read = { done: true, opened_at: at(-1) };
const hw = (over: Partial<StudentHomework>): StudentHomework => ({
  id: "h", lesson_id: null, test_id: null, title: "H", chapter_number: 5, due_at: at(5), done_at: null, started: false, ...over,
});
const step = (tests5: HomeTest[], lessons: HomeLesson[], homework: StudentHomework[] = [], mistakes = 0, tests6: HomeTest[] = []) =>
  nextStep({ chapters: [{ number: 5, title: "", tests: tests5 }, { number: 6, title: "", tests: tests6 }], lessons, homework, mistakes, now: NOW });

describe("what to do next", () => {
  it("starts with the first lesson", () => expect(step([test(1)], [lesson("x", 5)])).toMatchObject({ href: "/lesson/x", why: "Start here" }));
  it("a running test comes before everything", () =>
    expect(step([test(1, { attempts: [{ id: "a", status: "in_progress", score: null, total: null, counts: true, unfinished: false }] })], [], [hw({ lesson_id: "x" })])).toMatchObject({ href: "/attempt/a" }));
  it("then homework, if it can be done", () => {
    const lessons = [lesson("x", 5, { opened_at: at(-1) }), lesson("y", 6)];
    expect(step([], lessons, [hw({ lesson_id: "y" })])).toMatchObject({ href: "/lesson/y", why: "Your homework" });
    expect(step([], lessons, [hw({ lesson_id: "y", due_at: at(-1) })])).toMatchObject({ why: "Homework, past its time" });
    expect(step([], lessons, [hw({ lesson_id: "y", done_at: at(-1) })])).toMatchObject({ href: "/lesson/x" });
    expect(step([test(1, { is_open: false })], lessons, [hw({ test_id: "t1" })])).toMatchObject({ href: "/lesson/x" });
  });
  it("finish the lesson, take its test, learn the rest, take the next test", () => {
    const [half, done, more] = [lesson("x", 5, { opened_at: at(-1), label: "Part 2" }), lesson("x", 5, read), lesson("y", 5)];
    expect(step([test(1)], [half, more])).toMatchObject({ href: "/lesson/x", detail: "Continue: Part 2" });
    expect(step([test(1), test(2)], [done, more])).toMatchObject({ href: "/test/t1", why: "Lesson finished. Now take its test" });
    expect(step([test(1, tried()), test(2)], [done, more])).toMatchObject({ href: "/lesson/y" });
    expect(step([test(1, tried()), test(2)], [done])).toMatchObject({ href: "/test/t2", why: "Ready for the next test" });
  });
  it("does not hold a student at the last part of a lesson", () => {
    const at67 = lesson("x", 5, { opened_at: at(-1), seen: 4, total: 6 });
    expect(step([test(1)], [at67])).toMatchObject({ href: "/test/t1", why: "You have seen most of the lesson. Try its test" });
    expect(step([test(1)], [{ ...at67, seen: 3 }])).toMatchObject({ href: "/lesson/x" });
    expect(step([test(1, { is_open: false })], [at67])).toMatchObject({ href: "/lesson/x" });
    expect(step([test(1, tried()), test(2)], [at67])).toMatchObject({ href: "/lesson/x" });
  });
  it("then mistakes, then the next chapter, then nothing", () => {
    const done = [lesson("x", 5, read)];
    expect(step([test(1, tried())], done, [], 3)).toMatchObject({ href: "/practice", detail: "3 questions to get right" });
    expect(step([test(1, tried())], [...done, lesson("z", 6)])).toMatchObject({ href: "/lesson/z", why: "Start the next chapter" });
    expect(step([test(1, tried())], done, [], 0, [test(1)])).toMatchObject({ kind: "test" });
    expect(step([test(1, tried())], done)).toBeNull();
  });
  it("an unfinished test still has to be done once the teacher gives a second chance", () => {
    expect(step([test(1, { ...tried({ unfinished: true }), attempts_left: 1 })], [lesson("x", 5, read)])).toMatchObject({ href: "/test/t1" });
    expect(step([test(1, tried({ unfinished: true }))], [lesson("x", 5, read)])).toBeNull();
  });
});

describe("stars and badges", () => {
  const events = (over: Partial<RewardEvents> = {}): RewardEvents => ({ now: at(0), lessons: [], tests: [], fixed: [], homework: [], chapter_lessons: { 5: 1 }, ...over });
  it("weeks start on Monday, Indian time", () => {
    expect(weekOf("2026-12-27T18:29:00Z")).toBe(weekOf("2026-12-21T00:00:00Z")); // Sunday 11:59 pm
    expect(weekOf("2026-12-27T18:30:00Z")).toBe(weekOf(at(0))); // Monday 12 am
  });
  it("counts this week, and remembers the best one", () => {
    const old = at(-24 * 14);
    const r = rewards(events({ lessons: [{ chapter: 5, at: old }, { chapter: 5, at: old }], tests: [{ chapter: 5, pct: 74, at: at(0) }, { chapter: 5, pct: 75, at: at(0) }], homework: [at(0)], fixed: Array(9).fill(at(0)) }));
    expect(r).toMatchObject({ stars: 1 + 2 + 1 + 1, best: 5, total: 9 });
  });
  it("gives each badge for its own reason", () => {
    const t = (pct: number, chapter = 5) => ({ chapter, pct, at: at(0) });
    const badges = (over: Partial<RewardEvents>) => rewards(events(over)).badges;
    expect(badges({})).toEqual([]);
    expect(badges({ tests: [t(50), t(70)] })).toEqual(["first_test", "improver"]);
    expect(badges({ tests: [t(50), t(70, 6)] })).toEqual(["first_test"]);
    expect(badges({ tests: [t(75), t(80), t(90)] })).toEqual(["first_test", "high_flyer"]);
    expect(badges({ lessons: [{ chapter: 5, at: at(0) }], tests: [t(75)] })).toContain("chapter");
    expect(badges({ lessons: [{ chapter: 5, at: at(0) }], tests: [t(75)], chapter_lessons: { 5: 2 } })).not.toContain("chapter");
    expect(badges({ fixed: Array(10).fill(at(0)), homework: [at(0), at(0), at(-24 * 7), at(-24 * 14)] })).toEqual(["fixer", "on_time", "regular"]);
  });
});

describe("homework words", () => {
  it("knows done, late, past its time and started", () => {
    const s = (due: number, done: number | null, started = false) => homeworkState({ due_at: at(due), done_at: done === null ? null : at(done), started }, NOW);
    expect([s(1, -1), s(-2, -1), s(-1, null, true), s(1, null, true), s(1, null)]).toEqual(["done", "late", "overdue", "started", "waiting"]);
  });
  it("speaks about Indian days and times", () => {
    expect(dueText(at(3), NOW)).toBe("today, 6:30 pm");
    expect(dueText(at(9), NOW)).toBe("tomorrow, 12:30 am");
    expect(dueText(at(-24), NOW)).toBe("yesterday, 3:30 pm");
    expect(dueText(at(72), NOW)).toMatch(/^Mon,? 4 Jan, 3:30 pm$/);
    expect(tomorrowEvening(NOW)).toBe("2027-01-02T20:00");
    expect(fromBox("2027-01-02T20:00").toISOString()).toBe("2027-01-02T14:30:00.000Z");
  });
});

describe("the slow-down reminder", () => {
  it("comes after two first answers without reading, and goes after one with reading", () => {
    const p = newPace();
    const q = (id: string, from: number, ms: number) => (p.show(id, from), p.answer(id, from + ms));
    expect([q("a", 0, 1000), q("b", 2000, 1000), q("c", 4000, 9000), q("d", 20_000, 500)]).toEqual([false, true, false, false]);
  });
  it("counts the time of earlier visits, and ignores a changed answer", () => {
    const p = newPace();
    p.show("a", 0); p.show("b", 8000); p.show("a", 9000);
    expect(p.answer("a", 9100)).toBe(false); // read for 8 seconds before
    p.show("c", 10_000);
    expect(p.answer("c", 10_500)).toBe(false);
    expect(p.answer("c", 10_900)).toBe(false); // the same question again
  });
});

describe("words for the teacher and for parents", () => {
  it("says for whom a test is open, and how", () => {
    const a = (section: string, over = {}) => ({ section, is_open: true, mode: "class", closes_at: null, ...over });
    expect(openFor([a("A"), a("B"), a("C")])).toBe("all sections (class test)");
    expect(openFor([a("A", { closes_at: at(1) }), a("B", { mode: "practice" }), a("C", { is_open: false })])).toBe("8-A (class test until 4:30 pm), 8-B (home practice)");
    expect(openFor([a("A", { is_open: false })])).toBe("nobody");
  });
  it("weighs the average by tests, and always has something to do next", () => {
    const c = (number: number, over = {}) => ({ number, title: "T", lessons: 1, lessons_done: 1, tests: 0, average: null, practice: 0, unfinished: 0, ...over });
    const r = (chapters: Report["chapters"]) => ({ id: "", name: "", section: "A", roll_no: 1, chapters, homework: { due: 2, on_time: 1, late: 0 }, revise: [], rewards: {} as RewardEvents });
    const s = summary(r([c(5, { tests: 3, average: 80 }), c(6, { tests: 1, average: 40, unfinished: 1, lessons_done: 0 })]));
    expect(s).toMatchObject({ tests: 4, average: 70, lessons: 2, lessons_done: 1 });
    expect(s.going_well).toEqual(["Strong in Chapter 5 (T).", "Homework done on time: 1 of 2."]);
    expect(s.next).toEqual(["Revise Chapter 6 (T): the average there is below 60%.", "One test was started but not finished.", "Finish the lessons of Chapter 6."]);
    expect(summary(r([c(5)]))).toMatchObject({ average: null, next: ["No class test finished yet."] });
  });
});
