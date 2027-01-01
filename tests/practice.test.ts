import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ActivityRow } from "../src/lib/activity";
import type { AdminHomework, StudentHomework } from "../src/lib/homework";
import type { Report } from "../src/lib/report";
import { rewards, type RewardEvents } from "../src/lib/rewards";
import type { AttemptResult, HomeChapter, Mistakes, PractiseReply } from "../src/lib/types";
import { newDatabase } from "./new-database";

let db: PGlite;
let asha: string, bina: string, chapter: string, test: string, lesson: string;
const runner = "00000000-0000-4000-8000-0000000000a1";
const val = async <T>(sql: string, params: unknown[] = []) =>
  Object.values((await db.query<Record<string, T>>(sql, params)).rows[0] ?? {})[0] as T;
const student = (name: string, section: string, roll: number) =>
  val<string>("insert into students (name, section, roll_no, pin_hash) values ($1, $2, $3, '$2b$10$x') returning id", [name, section, roll]);
const access = (change: string, section = "A") => db.query(`update test_access set ${change} where test_id = $1 and section = $2`, [test, section]);
const PRACTICE = "is_open = true, mode = 'practice', closes_at = null";
const start = (s = asha) => val<{ attempt_id?: string; error?: string }>("select start_attempt($1, $2)", [s, test]);
/** Takes the whole test. One letter for each question, in the order of the file; a dot is not answered. */
const take = async (picks: string, s = asha) => {
  const { attempt_id, error } = await start(s);
  if (!attempt_id) throw new Error(error);
  await db.query("select open_attempt($1, $2, $3)", [s, attempt_id, runner]);
  const { rows } = await db.query<{ id: string }>("select id from questions where test_id = $1 order by position", [test]);
  const answers = rows.flatMap((q, i) => (picks[i] === "." ? [] : [{ question_id: q.id, option_id: picks[i] }]));
  expect(await val("select submit_attempt($1, $2, $3, $4, false)", [s, attempt_id, runner, JSON.stringify(answers)])).toBe("done");
  return attempt_id;
};
const result = (id: string, s = asha) => val<AttemptResult>("select attempt_result($1, $2)", [id, s]);
const home = async (s = asha) => (await val<HomeChapter[]>("select student_home($1)", [s]))[0].tests[0];
const mistakes = (s = asha) => val<Mistakes>("select mistakes_to_practise($1)", [s]);
const practise = (q: string, option: string, s = asha) => val<PractiseReply>("select practise_mistake($1, $2, $3)", [s, q, option]);
const card = async (s = asha) => (await val<{ students: ActivityRow[] }>("select admin_activity()")).students.find((x) => x.id === s)!;
const report = async (s = asha) => (await val<Report[]>("select admin_reports(null, $1)", [s]))[0];

beforeAll(async () => { db = await newDatabase(); });
beforeEach(async () => {
  await db.exec("truncate students, chapters, tests, lessons, attempts, homework cascade");
  [asha, bina] = [await student("Asha", "A", 1), await student("Bina", "B", 2)];
  const options = ["1", "2", "3", "4"].map((text, i) => ({ id: "abcd"[i], text }));
  await db.query("select import_tests($1)", [JSON.stringify({ chapter: { number: 5, title: "Lists" }, tests: [{ number: 1, title: "Test 1", level: "easy", duration_minutes: 15,
    questions: [1, 2, 3, 4].map((position) => ({ position, type: "mcq", prompt: `Q${position}`, options, correct_option_id: "a", explanation: "WHY" })) }] })]);
  [chapter, test] = [await val("select id from chapters"), await val("select id from tests")];
  await db.exec("update tests set status = 'published'; update test_access set is_open = true");
  lesson = await val("insert into lessons (chapter_id, slug, title, html) values ($1, 'l', 'L', 'x') returning id", [chapter]);
});

describe("unfinished tests", () => {
  it("are kept, but are no mark: fewer than half of the questions answered", async () => {
    await take("a...");
    expect(await home()).toMatchObject({ attempts: [{ score: 1, total: 4, unfinished: true, counts: true }] });
    expect(await card()).toMatchObject({ tests: 0, average: null, unfinished: 1, needs_chance: 1 });
    await take("ab..", bina); // half is enough
    expect(await card(bina)).toMatchObject({ tests: 1, average: 25, unfinished: 0, needs_chance: 0 });
  });
  it("get one second chance, also after a double click, and the new mark counts", async () => {
    await take("a...");
    expect((await start()).error).toBe("no_attempts_left");
    const give = () => val<object[]>("select second_chance($1)", [asha]);
    expect(await give()).toEqual([{ title: "Chapter 5, Test 1", open: true }]);
    expect(await give()).toEqual([]);
    expect(await card()).toMatchObject({ unfinished: 1, needs_chance: 0 });
    await take("aaab");
    expect(await card()).toMatchObject({ unfinished: 0, tests: 1, average: 75 });
    expect((await start()).error).toBe("no_attempts_left");
  });
  it("are not unfinished any more when the teacher lets the student carry on", async () => {
    const a = await take("a...");
    await db.query("update attempts set end_reason = 'left_test', status = 'auto_submitted' where id = $1", [a]);
    expect(await val("select allow_continue($1)", [a])).toBe("ok");
    expect((await db.query("select unfinished, answered from attempts")).rows).toEqual([{ unfinished: false, answered: null }]);
  });
});

describe("class test for a fixed time", () => {
  it("opens, closes by itself, and never stops a student who has started", async () => {
    await access("closes_at = now() + interval '10 minutes'");
    expect(await home()).toMatchObject({ is_open: true, mode: "class" });
    const { attempt_id } = await start();
    await access("closes_at = now() - interval '1 second'");
    await access("closes_at = now() - interval '1 second'", "B");
    expect(await home(bina)).toMatchObject({ is_open: false, closes_at: null });
    expect((await start(bina)).error).toBe("not_open");
    expect((await start()).attempt_id).toBe(attempt_id); // carries on
    await db.exec("select finalise_expired()");
    expect((await db.query("select is_open from test_access where section <> 'C'")).rows).toEqual([{ is_open: false }, { is_open: false }]);
    expect(await val("select status from attempts")).toBe("in_progress");
  });
});

describe("home practice", () => {
  beforeEach(() => access(PRACTICE));
  it("shows the answers at once, can be repeated, and is never a mark", async () => {
    const a = await take("abbb");
    expect(await result(a)).toMatchObject({ counts: false, released: true, score: 1 });
    await take("aaaa");
    expect(await home()).toMatchObject({ mode: "practice", attempts_left: 18, class_left: 1 });
    expect(await card()).toMatchObject({ tests: 0, average: null, practice: 1 });
    expect(await val("select admin_marks('A', $1) -> 'students' -> 0 -> 'scores'", [chapter])).toEqual({});
    expect(await val("select admin_analysis($1, null) -> 'attempts'", [test])).toBe(0);
    expect(await val("select admin_fair_play($1, null) -> 'attempts'", [test])).toEqual([]);
    const d = await val<Record<string, unknown>>("select admin_dashboard(null, null, null)");
    expect(d).toMatchObject({ attempted: 0, average: null, recent: [{ counts: false }, { counts: false }] });
  });
  it("leaves the class attempt alone, and hides its answers again during the class test", async () => {
    const a = await take("abbb");
    await access("mode = 'class'");
    expect(await result(a)).toMatchObject({ released: false, questions: null });
    expect((await mistakes()).left).toBe(0);
    const b = await take("aabb");
    expect(await result(b)).toMatchObject({ counts: true, released: false, attempt_no: 2 });
    expect(await card()).toMatchObject({ tests: 1, average: 50 });
    expect(await val("select admin_fair_play($1, 'A') #> '{attempts,0,attempt_no}'", [test])).toBe(1);
    expect((await start()).error).toBe("no_attempts_left");
    await access("is_open = false");
    expect((await result(a)).released).toBe(true);
    expect((await result(b)).released).toBe(false); // the class attempt still waits for the teacher
  });
  it("counts no absence", async () => {
    const { attempt_id } = await start();
    await db.query("select open_attempt($1, $2, $3)", [asha, attempt_id, runner]);
    for (const n of [1, 2, 3])
      expect(await val("select record_leave($1, $2, $3, $4, 'tab', 60000, true)", [asha, attempt_id, runner, `00000000-0000-4000-8000-00000000000${n}`]))
        .toMatchObject({ result: "ok", leaves: 0 });
    expect(await val("select count(*)::int from attempt_leaves")).toBe(0);
  });
  it("stays open when the teacher shows a section the answers; a class test is locked", async () => {
    expect(await val("select release_answers($1, 'A', true)", [test])).toBe(0);
    await db.query("select release_answers($1, 'B', true)", [test]);
    expect((await db.query("select is_open, answers_released from test_access where section <> 'C' order by section")).rows)
      .toEqual([{ is_open: true, answers_released: true }, { is_open: false, answers_released: true }]);
  });
});

describe("practising mistakes", () => {
  it("offers only what was wrong, only when the answers may be seen, and never sends the answer first", async () => {
    await take("abc.");
    expect(await mistakes()).toMatchObject({ left: 0, questions: [] });
    const { rows } = await db.query<{ id: string }>("select id from questions order by position");
    expect(await practise(rows[1].id, "a")).toEqual({ result: "gone" }); // asking directly does not help either
    await db.query("select release_answers($1, 'A', true)", [test]);
    const m = await mistakes();
    expect(m.left).toBe(3);
    expect(m.questions.map((q) => q.prompt).sort()).toEqual(["Q2", "Q3", "Q4"]);
    expect(JSON.stringify(m)).not.toMatch(/correct|explanation|WHY/);
    expect(await mistakes(bina)).toMatchObject({ left: 0 });
    expect(await practise(m.questions[0].id, "a", bina)).toEqual({ result: "gone" });
    expect(await practise(m.questions[0].id, "z")).toEqual({ result: "invalid" });
  });
  it("a right answer takes a question off the list, a wrong one does not, and marks never change", async () => {
    const a = await take("abbb");
    await db.query("select release_answers($1, 'A', true)", [test]);
    const [q] = (await mistakes()).questions;
    expect(await practise(q.id, "b")).toEqual({ result: "ok", right: false, correct: "a", explanation: "WHY" });
    expect((await mistakes()).left).toBe(3);
    expect(await practise(q.id, "a")).toMatchObject({ right: true });
    expect((await mistakes()).left).toBe(2);
    expect(await practise(q.id, "a")).toEqual({ result: "gone" });
    expect((await result(a)).score).toBe(1);
    await access(PRACTICE);
    await take("abbb"); // wrong again: it comes back
    expect((await mistakes()).left).toBe(3);
  });
  it("is shut during a test", async () => {
    await take("abbb");
    await db.query("select release_answers($1, 'A', true)", [test]);
    const [q] = (await mistakes()).questions;
    await access(PRACTICE);
    await start();
    expect(await mistakes()).toMatchObject({ locked: true, questions: [] });
    expect(await practise(q.id, "a")).toEqual({ result: "locked" });
  });
});

describe("homework", () => {
  const set = (what: { lesson?: string; test?: string }, due = "2 days", sections = ["A"]) =>
    val<number>(`select set_homework($1, $2, $3, now() + interval '${due}')`, [sections, what.lesson ?? null, what.test ?? null]);
  const mine = (s = asha) => val<StudentHomework[]>("select student_homework($1)", [s]);

  it("opens a locked test as practice, and leaves an open class test as it is", async () => {
    await access("is_open = false", "B");
    expect(await set({ test }, "2 days", ["A", "B"])).toBe(1);
    expect((await db.query("select mode, is_open from test_access where section <> 'C' order by section")).rows)
      .toEqual([{ mode: "class", is_open: true }, { mode: "practice", is_open: true }]);
  });
  it("is done by a full try or a finished lesson, and setting it again only moves the time", async () => {
    await set({ lesson });
    await set({ test });
    await set({ test }, "3 days");
    expect(await mine()).toMatchObject([{ lesson_id: lesson, done_at: null, started: false }, { test_id: test, done_at: null, started: false }]);
    expect(await mine(bina)).toEqual([]);
    await take("a...");
    expect((await mine())[1]).toMatchObject({ done_at: null, started: true });
    await db.query("select open_lesson($1, $2)", [asha, lesson]);
    await db.query(`select save_lesson($1, $2, 's1', 'x', '["s1"]', 1)`, [asha, lesson]);
    expect((await mine())[0].done_at).not.toBeNull();
    const all = await val<AdminHomework[]>("select admin_homework()");
    expect(all.map((h) => [h.section, h.kind, h.students.length])).toEqual([["A", "test", 1], ["A", "lesson", 1]]);
  });
  it("disappears from the student's page a week after it was due and done", async () => {
    await set({ lesson });
    await db.query("insert into lesson_progress (student_id, lesson_id, finished_at) values ($1, $2, now() - interval '9 days')", [asha, lesson]);
    await db.exec("update homework set due_at = now() - interval '8 days'");
    expect(await mine()).toEqual([]);
    await db.exec("update lesson_progress set finished_at = null");
    expect(await mine()).toHaveLength(1);
  });
});

describe("stars and the report", () => {
  it("come from finished work only, and the first full try of a test", async () => {
    await access(PRACTICE);
    await take("a...");
    await take("aabb");
    await take("aaaa");
    await val("select set_homework(array['A'], $1, null, now() + interval '1 day')", [lesson]);
    await db.query("insert into lesson_progress (student_id, lesson_id, finished_at) values ($1, $2, now())", [asha, lesson]);
    const e = await val<RewardEvents>("select student_rewards($1)", [asha]);
    expect(e).toMatchObject({ lessons: [{ chapter: 5 }], tests: [{ chapter: 5, pct: 50 }], fixed: [], chapter_lessons: { 5: 1 } });
    expect(e.homework).toHaveLength(1);
    expect(rewards(e)).toMatchObject({ stars: 4, badges: ["first_lesson", "first_test"] });
  });
  it("sums up one student or a whole section, without blocked students", async () => {
    await take("aaab");
    await db.query("insert into lesson_progress (student_id, lesson_id, finished_at) values ($1, $2, now())", [asha, lesson]);
    expect(await report()).toMatchObject({ name: "Asha", homework: { due: 0, on_time: 0, late: 0 }, revise: [],
      chapters: [{ number: 5, lessons: 1, lessons_done: 1, tests: 1, average: 75, practice: 0, unfinished: 0 }] });
    await db.query("select release_answers($1, 'A', true)", [test]);
    expect((await report()).revise).toEqual(["Q4"]);
    await student("Chand", "A", 3);
    await db.exec("update students set active = false where roll_no = 3");
    expect(await val<Report[]>("select admin_reports('A')")).toHaveLength(1);
  });
});
