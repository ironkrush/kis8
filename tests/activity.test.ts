import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Activity, type ActivityRow, findPartners, studentState, timeAgo } from "../src/lib/activity";
import type { AnswerSheet } from "../src/lib/fair-play";
import { newDatabase } from "./new-database";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const row = (over: Partial<ActivityRow> = {}): ActivityRow => ({
  id: "s1", name: "Asha", section: "A", roll_no: 1, active: true, wrong_pin: false, seen_at: null, last_at: null,
  lessons: 0, lessons_done: 0, tests: 0, average: null, practice: 0, unfinished: 0, needs_chance: 0, now_in: null, stopped: 0, left_twice: 0, fast: 0, ...over,
});
const state = (over: Partial<ActivityRow>, partners = {}) => studentState(row(over), NOW, partners);

describe("colour of a student", () => {
  it.each([
    [{}, "new"],
    [{ seen_at: ago(5), last_at: ago(5) }, "new"], // logged in, but opened nothing
    [{ lessons: 1 }, "learning"],
    [{ now_in: "Ch 5, Test 1" }, "learning"],
    [{ unfinished: 1 }, "learning"], // started, so not "new", and never red for it
    [{ practice: 2 }, "learning"],
    [{ tests: 1, average: 39 }, "low"],
    [{ tests: 1, average: 40 }, "middle"],
    [{ tests: 1, average: 74 }, "middle"],
    [{ tests: 1, average: 75 }, "good"],
    [{ tests: 1, average: 0 }, "low"],
    [{ tests: 1, average: 90, active: false }, "blocked"],
  ] as const)("%o is %s", (over, level) => expect(state(over).level).toBe(level));

  it("knows who is here now and who has gone quiet", () => {
    expect(state({ seen_at: ago(1) }).online).toBe(true);
    expect(state({ seen_at: ago(3) }).online).toBe(false);
    expect(state({ seen_at: ago(1), active: false }).online).toBe(false);
    expect(state({ lessons: 1, last_at: ago(60 * 24 * 8) }).quiet).toBe(true);
    expect(state({ lessons: 1, last_at: ago(60 * 24 * 6) }).quiet).toBe(false);
    expect(state({}).quiet).toBe(false); // never started is its own group
    expect([1, 5, 60, 180, 60 * 24, 60 * 72].map((m) => timeAgo(ago(m), NOW))).toEqual(
      ["just now", "5 min ago", "1 hour ago", "3 hours ago", "1 day ago", "3 days ago"]);
  });

  it("marks for cheating only on a strong sign or two weaker ones, and always says why", () => {
    expect(state({ stopped: 1 })).toMatchObject({ check: true, reasons: ["Test stopped for leaving it 3 times"] });
    expect(state({ left_twice: 1 }).check).toBe(true);
    expect(state({ fast: 1 })).toMatchObject({ check: false, reasons: ["Answered too fast to read"] });
    expect(state({ fast: 2 }).check).toBe(true);
    expect(state({}, { s1: [{ roll_no: 2, tests: 1 }] })).toMatchObject({ check: false, reasons: ["Same wrong answers as roll 2"] });
    expect(state({}, { s1: [{ roll_no: 2, tests: 2 }] })).toMatchObject({ check: false, reasons: ["Same wrong answers as roll 2 in 2 tests"] });
    expect(state({}, { s1: [{ roll_no: 2, tests: 3 }] }).check).toBe(true);
    expect(state({}, { s1: [{ roll_no: 2, tests: 1 }, { roll_no: 3, tests: 1 }] }).check).toBe(false);
    expect(state({ fast: 1 }, { s1: [{ roll_no: 2, tests: 1 }] }).check).toBe(true);
    expect(state({})).toMatchObject({ check: false, reasons: [] });
  });
});

describe("activity in the database", () => {
  let db: PGlite;
  let asha: string, bina: string, chand: string, test: string, lesson: string;
  const val = async <T>(sql: string, params: unknown[] = []) =>
    Object.values((await db.query<Record<string, T>>(sql, params)).rows[0] ?? {})[0] as T;
  const activity = (mark: string | null = null) => val<Omit<Activity, "students"> & { students: ActivityRow[] | null }>("select admin_activity($1)", [mark]);
  const one = async (id: string) => (await activity()).students!.find((s) => s.id === id)!;
  const student = (name: string, roll: number) =>
    val<string>("insert into students (name, section, roll_no, pin_hash) values ($1, 'A', $2, '$2b$10$x') returning id", [name, roll]);
  const finish = async (s: string, picks: string, over = "") => {
    const a = await val<string>(`insert into attempts (student_id, test_id, attempt_no, status, started_at, deadline_at, submitted_at, score, total, question_order, option_order)
      values ($1, $2, 1, 'submitted', now() - interval '10 minutes', now() + interval '5 minutes', now(), $3, 6, '[]', '{}') returning id`,
      [s, test, [...picks].filter((p) => p === "a").length]);
    await db.query(`insert into answers (attempt_id, question_id, selected_option_id, is_correct)
      select $1, q.id, substr($2, q.position, 1), substr($2, q.position, 1) = 'a' from questions q where q.test_id = $3`, [a, picks, test]);
    if (over) await db.query(`update attempts set ${over} where id = $1`, [a]);
    return a;
  };

  beforeAll(async () => { db = await newDatabase(); });
  beforeEach(async () => {
    await db.exec("truncate students, chapters, tests, lessons, attempts cascade");
    [asha, bina, chand] = [await student("Asha", 1), await student("Bina", 2), await student("Chand", 3)];
    const chapter = await val<string>("insert into chapters (number, title) values (5, 'C') returning id");
    test = await val("insert into tests (chapter_id, number, title, level, status) values ($1, 1, 'Test 1', 'easy', 'published') returning id", [chapter]);
    await db.query(`insert into questions (test_id, position, type, prompt, options, correct_option_id)
      select $1, n, 'mcq', 'Q', '[{"id":"a","text":"1"},{"id":"b","text":"2"},{"id":"c","text":"3"},{"id":"d","text":"4"}]', 'a' from generate_series(1, 6) n`, [test]);
    lesson = await val("insert into lessons (chapter_id, slug, title, html) values ($1, 'l', 'L', 'x') returning id", [chapter]);
  });

  it("counts visits, lessons and tests, and sends the list only when it changed", async () => {
    expect(await one(asha)).toMatchObject({ seen_at: null, last_at: null, lessons: 0, tests: 0, average: null, stopped: 0 });
    const { mark } = await activity();
    expect((await activity(mark)).students).toBeNull();
    await db.query("select mark_seen($1)", [asha]);
    expect((await activity(mark)).students).toHaveLength(3);
    expect((await one(asha)).seen_at).not.toBeNull();
    await db.query("select open_lesson($1, $2)", [asha, lesson]);
    await finish(asha, "aaabbb");
    expect(await one(asha)).toMatchObject({ lessons: 1, tests: 1, average: 50, fast: 0, now_in: null });
  });

  it("sees a stopped test, leaving twice, and answers that were too fast", async () => {
    await finish(asha, "aaaaaa", "end_reason = 'left_test', leave_count = 3");
    await finish(bina, "aaaaaa", "leave_count = 2");
    await finish(chand, "aaaaaa", "submitted_at = started_at + interval '20 seconds'");
    expect(await one(asha)).toMatchObject({ stopped: 1, left_twice: 0, fast: 0 });
    expect(await one(bina)).toMatchObject({ stopped: 0, left_twice: 1, fast: 0 });
    expect(await one(chand)).toMatchObject({ stopped: 0, left_twice: 0, fast: 1 });
  });

  it("finds partners from the wrong answers alone", async () => {
    await finish(asha, "bcdbcb");
    await finish(bina, "bcdbcb");
    for (let i = 0; i < 12; i++) await finish(await student(`S${i}`, 20 + i * 7), ["acdbcd", "adbcdb", "aadccd"][i % 3]);
    const sheets = await val<AnswerSheet[]>("select admin_wrong_answers()");
    expect(Object.values(sheets[0].attempts.find((a) => a.student_id === asha)!.answers)).not.toContain("a");
    expect(findPartners(sheets)).toEqual({ [asha]: [{ roll_no: 2, tests: 1 }], [bina]: [{ roll_no: 1, tests: 1 }] });
  });

  it("blocks and unblocks, ends the session, and can leave out students who have started", async () => {
    const version = () => val<number>("select session_version from students where id = $1", [asha]);
    const before = await version();
    await db.query("select open_lesson($1, $2)", [bina, lesson]);
    expect(await val("select set_active($1, false, true)", [[asha, bina]])).toBe(1);
    expect(await one(asha)).toMatchObject({ active: false });
    expect(await one(bina)).toMatchObject({ active: true });
    expect(await version()).toBe(before + 1);
    expect((await db.query("select active from begin_login('A', 1)")).rows).toEqual([{ active: false }]);
    expect(await val("select open_lesson($1, $2)->>'result'", [asha, lesson])).toBe("not_found");
    expect(await val("select set_active($1, false)", [[asha, bina]])).toBe(1); // Asha was blocked already
    expect(await val("select set_active($1, true)", [[asha, bina]])).toBe(2);
    expect((await db.query("select active from begin_login('A', 1)")).rows).toEqual([{ active: true }]);
  });
});
