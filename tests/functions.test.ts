import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { newDatabase } from "./new-database";

let db: PGlite;
let s1: string, s2: string, testId: string;
const hash = "$2b$10$notarealhashjustfortests";

async function val<T>(sql: string, params: unknown[] = []): Promise<T> {
  return Object.values((await db.query<Record<string, T>>(sql, params)).rows[0] ?? {})[0] as T;
}
type Start = { attempt_id?: string; error?: string; other_test?: boolean };
type View = { remaining_ms: number; questions: { id: string; type: string; selected: string | null; options: { id: string; text: string }[] }[] };
const start = (s = s1, t = testId) => val<Start>("select start_attempt($1, $2)", [s, t]);
const view = (s: string, a: string) => val<View | undefined>("select attempt_view($1, $2)", [s, a]);
const save = (s: string, a: string, answers: object[]) =>
  val<{ result: string }>("select save_answers($1, $2, $3)", [s, a, JSON.stringify(answers)]).then((r) => r.result);
const submit = (s: string, a: string, answers: object[] = []) =>
  val<string>("select submit_attempt($1, $2, $3, false)", [s, a, JSON.stringify(answers)]);
const attempt = async (a: string) =>
  (await db.query<{ status: string; score: number; total: number }>("select status, score, total from attempts where id = $1", [a])).rows[0];
/** Moves an attempt into the past, as if this many seconds had gone by since its deadline. */
const overdue = (a: string, seconds: number) =>
  db.query("update attempts set started_at = now() - interval '20 minutes', deadline_at = clock_timestamp() - make_interval(secs => $2) where id = $1", [a, seconds]);

const options = ["<table>", "<tr>", "<td>", "<li>"].map((text, i) => ({ id: "abcd"[i], text }));
const file = (number = 1, count = 4) => ({
  chapter: { number: 5, title: "Lists" },
  tests: [{ number, title: `Test ${number}`, level: "easy", duration_minutes: 15,
    questions: Array.from({ length: count }, (_, i) => i === 0
      ? { position: 1, type: "true_false", prompt: "Q1", options: [{ id: "a", text: "True" }, { id: "b", text: "False" }], correct_option_id: "a", explanation: "SECRET" }
      : { position: i + 1, type: "mcq", prompt: `Q${i + 1}`, options, correct_option_id: "a", explanation: "SECRET" }) }],
});

beforeAll(async () => { db = await newDatabase(); });
beforeEach(async () => {
  await db.exec("truncate students, chapters, tests, questions, attempts, answers, test_access, attempt_grants cascade");
  s1 = await val(`insert into students (name, section, roll_no, pin_hash) values ('One', 'A', 1, '${hash}') returning id`);
  s2 = await val(`insert into students (name, section, roll_no, pin_hash) values ('Two', 'A', 2, '${hash}') returning id`);
  await db.query("select import_tests($1)", [JSON.stringify(file())]);
  testId = await val("select id from tests");
  await db.exec("update tests set status = 'published'; update test_access set is_open = true where section = 'A'");
});

describe("login lock", () => {
  const tryLogin = async () => (await db.query<{ pin_hash: string | null }>("select * from begin_login('A', 1)")).rows[0];
  const minutes = () => val<number>("select round(extract(epoch from locked_until - now()) / 60)::int from students where roll_no = 1");
  const expire = () => db.exec("update students set locked_until = now() - interval '1 second' where roll_no = 1");

  it("allows 5 tries, then refuses, then doubles up to 30 minutes", async () => {
    for (const expected of [2, 4, 8, 16, 30, 30]) {
      for (let i = 0; i < 5; i++) expect((await tryLogin()).pin_hash).not.toBeNull();
      expect((await tryLogin()).pin_hash).toBeNull();
      expect(await minutes()).toBe(expected);
      await expire();
    }
  });
  it("a correct login resets everything", async () => {
    for (let i = 0; i < 4; i++) await tryLogin();
    await db.query("select login_succeeded($1)", [s1]);
    for (let i = 0; i < 5; i++) expect((await tryLogin()).pin_hash).not.toBeNull();
  });
  it("returns nothing for an unknown or inactive student", async () => {
    await db.exec("update students set active = false where roll_no = 1");
    expect(await tryLogin()).toBeUndefined();
    expect((await db.query("select * from begin_login('C', 9)")).rows).toHaveLength(0);
  });
  it("a new PIN ends sessions and unlocks", async () => {
    for (let i = 0; i < 5; i++) await tryLogin();
    await db.query("select set_pins($1)", [JSON.stringify([{ id: s1, pin_hash: hash }])]);
    expect(await val("select session_version from students where roll_no = 1")).toBe(2);
    expect((await tryLogin()).pin_hash).not.toBeNull();
  });
  it("keeps the readable PIN in step with the hash", async () => {
    const set = (row: object) => db.query("select set_pins($1)", [JSON.stringify([{ id: s1, pin_hash: hash, ...row }])]);
    const cipher = () => val("select max(pin_cipher) from student_pins where student_id = $1", [s1]);
    await set({ pin_cipher: "v1.one" });
    await set({ pin_cipher: "v1.two" });
    expect(await cipher()).toBe("v1.two");
    await set({}); // no readable copy: the old one must not stay
    expect(await cipher()).toBeNull();
  });
  it("adds all students or none", async () => {
    const row = (roll_no: number, n: number) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, section: "B", roll_no, name: "N", pin_hash: hash, pin_cipher: "v1.x" });
    const add = (rows: object[]) => val("select add_students($1)", [JSON.stringify(rows)]);
    await expect(add([row(1, 1), row(1, 2)])).rejects.toThrow(/unique/);
    expect(await val("select count(*)::int from students where section = 'B'")).toBe(0);
    expect(await add([row(1, 1), row(2, 2)])).toBe(2);
    expect(await val("select count(*)::int from student_pins")).toBe(2);
  });
});

describe("starting", () => {
  it("resumes the same attempt when started twice", async () => {
    const a = await start(), b = await start();
    expect(a.attempt_id).toBeTruthy();
    expect(b.attempt_id).toBe(a.attempt_id);
    expect(await val("select count(*)::int from attempts")).toBe(1);
  });
  it("refuses a draft, a closed test and another section", async () => {
    await db.exec("update tests set status = 'draft'");
    expect((await start()).error).toBe("not_open");
    await db.exec("update tests set status = 'published'; update test_access set is_open = false");
    expect((await start()).error).toBe("not_open");
    await db.exec("update test_access set is_open = (section = 'B')");
    expect((await start()).error).toBe("not_open");
  });
  it.each([15, 10, 7, 4, 2, 1])("gives nearby rolls a different question under every number (%i questions)", async (n) => {
    await db.query("select import_tests($1)", [JSON.stringify(file(9, n))]);
    const t = await val<string>("select id from tests where number = 9");
    const papers: string[][] = [];
    for (let roll = 1; roll <= 45; roll++) papers.push(await val<string[]>("select question_order($1, 'A', $2)", [t, roll]));
    for (const p of papers) expect(new Set(p).size).toBe(n); // every question once
    for (let a = 0; a < 45; a++)
      for (let b = a + 1; b < Math.min(45, a + n); b++) expect(papers[a].filter((q, i) => q === papers[b][i])).toEqual([]);
    // The next three rolls see the same question at least 3 numbers earlier or later.
    if (n === 15)
      for (let a = 0; a < 42; a++)
        for (const b of [a + 1, a + 2, a + 3])
          papers[a].forEach((q, i) => expect(Math.abs(papers[b].indexOf(q) - i)).toBeGreaterThanOrEqual(3));
  });
  it("uses that order in the test itself, and mixes another section differently", async () => {
    const a = (await start()).attempt_id!, b = (await start(s2)).attempt_id!;
    const ids = async (s: string, x: string) => (await view(s, x))!.questions.map((q) => q.id);
    const one = await ids(s1, a), two = await ids(s2, b);
    expect(one).toEqual(await val("select question_order($1, 'A', 1)", [testId]));
    expect([...one].sort()).toEqual([...two].sort());
    expect(one.some((q, i) => q === two[i])).toBe(false);
  });
  it("respects attempts allowed and an extra attempt for one student", async () => {
    for (const s of [s1, s2]) await submit(s, (await start(s)).attempt_id!);
    expect((await start()).error).toBe("no_attempts_left");
    await db.query("select grant_attempt($1, $2)", [s1, testId]);
    expect((await start()).attempt_id).toBeTruthy();
    expect((await start(s2)).error).toBe("no_attempts_left");
  });
  it("sends the student back to a test already in progress", async () => {
    await db.query("select import_tests($1)", [JSON.stringify(file(2))]);
    await db.exec("update tests set status = 'published'; update test_access set is_open = true");
    const a = await start();
    const second = await val<string>("select id from tests where number = 2");
    expect(await start(s1, second)).toEqual({ attempt_id: a.attempt_id, other_test: true });
  });
});

describe("during", () => {
  it("never includes the correct answer or explanation", async () => {
    const v = await view(s1, (await start()).attempt_id!);
    const text = JSON.stringify(v);
    expect(text).not.toMatch(/SECRET|correct|explanation/);
    expect(text).toContain("<table>");
  });
  it("shuffles per student but not true/false options, and keeps the order on refresh", async () => {
    await db.exec("truncate chapters cascade");
    await db.query("select import_tests($1)", [JSON.stringify(file(1, 15))]);
    testId = await val("select id from tests");
    await db.exec("update tests set status = 'published'; update test_access set is_open = true");
    const a = (await start()).attempt_id!;
    const v1 = (await view(s1, a))!, again = (await view(s1, a))!;
    const v2 = (await view(s2, (await start(s2)).attempt_id!))!;
    expect(again.questions).toEqual(v1.questions);
    expect(v2.questions.map((q) => q.id)).not.toEqual(v1.questions.map((q) => q.id));
    expect(v1.questions).toHaveLength(15);
    expect(v1.questions.find((q) => q.type === "true_false")!.options.map((o) => o.id)).toEqual(["a", "b"]);
    expect(v1.questions.some((q) => q.type === "mcq" && q.options.map((o) => o.id).join("") !== "abcd")).toBe(true);
  });
  it("keeps answers and hides the attempt from other students", async () => {
    const a = (await start()).attempt_id!;
    const q = (await view(s1, a))!.questions[0];
    expect(await save(s1, a, [{ question_id: q.id, option_id: "a" }])).toBe("saved");
    expect(await save(s1, a, [{ question_id: q.id, option_id: "b" }])).toBe("saved");
    expect((await view(s1, a))!.questions[0].selected).toBe("b");
    expect(await view(s2, a)).toBeFalsy();
    expect(await save(s2, a, [{ question_id: q.id, option_id: "a" }])).toBe("not_found");
    expect(await submit(s2, a)).toBe("not_found");
    expect(await val("select attempt_result($1, $2)", [a, s2])).toBeFalsy();
  });
  it("refuses an option or question that does not belong", async () => {
    const a = (await start()).attempt_id!;
    const q = (await view(s1, a))!.questions[0];
    expect(await save(s1, a, [{ question_id: q.id, option_id: "z" }])).toBe("invalid");
    expect(await save(s1, a, [{ question_id: s1, option_id: "a" }])).toBe("invalid");
  });
  it("accepts an answer 3 seconds late and refuses one 6 seconds late", async () => {
    const a = (await start()).attempt_id!;
    const [q1, q2] = (await view(s1, a))!.questions;
    await overdue(a, 3);
    expect(await save(s1, a, [{ question_id: q1.id, option_id: "a" }])).toBe("saved");
    await overdue(a, 6);
    expect(await save(s1, a, [{ question_id: q2.id, option_id: "a" }])).toBe("late");
    expect(await submit(s1, a, [{ question_id: q2.id, option_id: "a" }])).toBe("done");
    expect(await attempt(a)).toEqual({ status: "auto_submitted", score: 1, total: 4 });
  });
});

describe("finishing", () => {
  it("submits once even when sent twice, and refuses later answers", async () => {
    const a = (await start()).attempt_id!;
    const qs = (await view(s1, a))!.questions;
    await submit(s1, a, qs.slice(0, 3).map((q) => ({ question_id: q.id, option_id: "a" })));
    expect(await submit(s1, a, [{ question_id: qs[3].id, option_id: "a" }])).toBe("done");
    expect(await attempt(a)).toEqual({ status: "submitted", score: 3, total: 4 });
    expect(await save(s1, a, [{ question_id: qs[3].id, option_id: "a" }])).toBe("finished");
  });
  it("grades an abandoned test, but only after the grace period", async () => {
    const a = (await start()).attempt_id!;
    await save(s1, a, [{ question_id: (await view(s1, a))!.questions[0].id, option_id: "a" }]);
    await overdue(a, 2);
    expect(await val("select finalise_expired()")).toBe(0);
    await overdue(a, 6);
    expect(await val("select finalise_expired()")).toBe(1);
    expect(await val("select finalise_expired()")).toBe(0);
    expect(await attempt(a)).toEqual({ status: "auto_submitted", score: 1, total: 4 });
    const chapter = await val<string>("select id from chapters");
    const marks = await val<{ students: { scores: Record<string, { best: number }> }[] }>("select admin_marks('A', $1)", [chapter]);
    expect(marks.students[0].scores[testId].best).toBe(1);
    expect(marks.students[1].scores).toEqual({}); // not attempted is not 0
  });
  it("shows correct answers as soon as the attempt is finished, and not before", async () => {
    const a = (await start()).attempt_id!;
    const result = () => val<{ released: boolean; questions: unknown } | null>("select attempt_result($1, $2)", [a, s1]);
    expect(await result()).toMatchObject({ released: false, questions: null });
    await submit(s1, a);
    expect(await result()).toMatchObject({ released: true, score: 0 });
    expect(JSON.stringify(await result())).toContain("SECRET");
  });
  it("does not show a finished attempt to a classmate who is still working", async () => {
    const a = (await start()).attempt_id!;
    await start(s2);
    await submit(s1, a);
    expect(await val("select attempt_result($1, $2)", [a, s2])).toBeNull();
  });
  it("recalculates every mark when the correct answer changes", async () => {
    const a = (await start()).attempt_id!, b = (await start(s2)).attempt_id!;
    const q = (await view(s1, a))!.questions.find((x) => x.type === "mcq")!;
    await submit(s1, a, [{ question_id: q.id, option_id: "a" }]);
    await submit(s2, b, [{ question_id: q.id, option_id: "c" }]);
    expect([(await attempt(a)).score, (await attempt(b)).score]).toEqual([1, 0]);
    expect(await val("select change_correct_option($1, 'c')", [q.id])).toBe(2);
    expect([(await attempt(a)).score, (await attempt(b)).score]).toEqual([0, 1]);
  });
});

describe("admin", () => {
  it("imports drafts, replaces a draft, and refuses published or attempted tests", async () => {
    await expect(db.query("select import_tests($1)", [JSON.stringify(file())])).rejects.toThrow(/already published/);
    await db.exec("update tests set status = 'draft'");
    await db.query("select import_tests($1)", [JSON.stringify(file(1, 2))]);
    expect(await val("select count(*)::int from questions")).toBe(2);
    await db.exec("update tests set status = 'published'");
    await start();
    await db.exec("update tests set status = 'draft'");
    await expect(db.query("select import_tests($1)", [JSON.stringify(file())])).rejects.toThrow(/already has attempts/);
  });
  it("sums up the dashboard and question analysis", async () => {
    const a = (await start()).attempt_id!;
    const q = (await view(s1, a))!.questions[0];
    await submit(s1, a, [{ question_id: q.id, option_id: "a" }]);
    await start(s2);
    const d = await val<Record<string, unknown[]>>("select admin_dashboard('A', null, null)");
    expect(d).toMatchObject({ strength: 2, attempted: 1, average: 25, by_section: [{ label: "8-A", pct: 25, n: 1 }] });
    expect(d.live).toHaveLength(1);
    expect(d.recent).toHaveLength(1);
    const an = await val<{ attempts: number; questions: { id: string; pct: number }[] }>("select admin_analysis($1, null)", [testId]);
    expect(an.attempts).toBe(1);
    expect(an.questions.at(-1)).toMatchObject({ id: q.id, pct: 100 });
    expect(an.questions[0].pct).toBe(0);
  });
  it("lists a student's tests with their state", async () => {
    await start();
    const home = await val<{ number: number; tests: Record<string, unknown>[] }[]>("select student_home($1)", [s1]);
    expect(home[0].tests[0]).toMatchObject({ is_open: true, attempts_left: 0, question_count: 4 });
  });
});
