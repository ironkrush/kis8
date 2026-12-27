import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newDatabase } from "./new-database";

let db: PGlite;
let asha: string, bina: string, lesson: string, test: string;
const hash = "$2b$10$notarealhashjustfortests";

async function val<T>(sql: string, params: unknown[] = []): Promise<T> {
  return Object.values((await db.query<Record<string, T>>(sql, params)).rows[0] ?? {})[0] as T;
}
type Opened = { result: string; html?: string; spot?: string | null; seen?: string[]; state?: object };
type Row = { id: string; seen: number; total: number; label: string | null; done: boolean };
const open = (s = asha) => val<Opened>("select open_lesson($1, $2)", [s, lesson]);
const save = (spot: string, seen: string[], total = 3, s = asha, state = {}) =>
  val<string>("select save_lesson($1, $2, $3, $4, $5, $6, $7)", [s, lesson, spot, `At ${spot}`, JSON.stringify(seen), total, JSON.stringify(state)]);
const check = (s = asha) => val<string>("select save_lesson($1, $2)", [s, lesson]);
const list = (s = asha) => val<{ locked: boolean; lessons: Row[] }>("select student_lessons($1)", [s]);
const startTest = () =>
  db.query(`insert into attempts (student_id, test_id, attempt_no, deadline_at, question_order, option_order)
    values ($1, $2, 1, now() + interval '15 minutes', '[]', '{}')`, [asha, test]);

beforeAll(async () => { db = await newDatabase(); });
beforeEach(async () => {
  await db.exec("truncate students, chapters, tests, lessons, attempts cascade");
  asha = await val(`insert into students (name, section, roll_no, pin_hash) values ('Asha', 'A', 1, '${hash}') returning id`);
  bina = await val(`insert into students (name, section, roll_no, pin_hash) values ('Bina', 'B', 1, '${hash}') returning id`);
  const chapter = await val(`insert into chapters (number, title) values (8, 'NLP') returning id`);
  lesson = await val("insert into lessons (chapter_id, slug, title, html) values ($1, 'nlp', 'NLP', '<p>Hi</p>') returning id", [chapter]);
  test = await val("insert into tests (chapter_id, number, title, level) values ($1, 1, 'T', 'easy') returning id", [chapter]);
});

describe("lessons", () => {
  it("shows a new lesson to every section, until it is hidden from one", async () => {
    expect((await list(asha)).lessons).toHaveLength(1);
    expect((await list(bina)).lessons).toHaveLength(1);
    await db.query("insert into lesson_access values ($1, 'A', false)", [lesson]);
    expect((await list(asha)).lessons).toHaveLength(0);
    expect((await open(asha)).result).toBe("not_found");
    expect(await check(asha)).toBe("not_found");
    expect((await open(bina)).result).toBe("ok");
  });

  it("opens where the student stopped", async () => {
    expect(await open()).toMatchObject({ result: "ok", html: "<p>Hi</p>", spot: null, seen: [] });
    expect(await save("1.2", ["0.0", "1.2"], 5, asha, { stars: 4 })).toBe("ok");
    expect(await open()).toMatchObject({ spot: "1.2", seen: ["0.0", "1.2"], state: { stars: 4 } });
    expect((await open(bina)).spot).toBeNull();
    expect((await list()).lessons[0]).toMatchObject({ seen: 2, total: 5, label: "At 1.2", done: false });
  });

  it("only ever adds steps, and stays finished", async () => {
    await open();
    await save("0", ["0", "1"]);
    await save("2", ["2"]); // another device that has seen less
    expect((await list()).lessons[0]).toMatchObject({ seen: 3, done: true });
    await save("0", ["0"], 4); // the lesson got a new step later
    expect((await list()).lessons[0]).toMatchObject({ seen: 3, total: 4, done: true });
  });

  it("does not save before the lesson was opened", async () => {
    expect(await save("0", ["0"])).toBe("not_open");
    expect((await list()).lessons[0].seen).toBe(0);
  });

  it("is locked while the student has a test running, and opens again after it", async () => {
    await open();
    await save("1", ["0", "1"]);
    await startTest();
    expect((await list()).locked).toBe(true);
    expect(await open()).toEqual({ result: "locked" }); // no page is sent
    expect(await save("2", ["2"])).toBe("locked");
    expect(await check()).toBe("locked");
    expect(await check(bina)).toBe("ok"); // nobody else is stopped
    await db.exec("update attempts set started_at = now() - interval '20 minutes', deadline_at = now() - interval '5 minutes'");
    expect(await check()).toBe("ok");
    expect(await open()).toMatchObject({ result: "ok", spot: "1" });
  });

  it("gives the teacher one section with everyone in it, also those who have not started", async () => {
    await db.exec(`insert into students (name, section, roll_no, pin_hash) values ('Chetan', 'A', 2, '${hash}')`);
    await open();
    await save("1", ["0", "1"]);
    await db.query("insert into lesson_access values ($1, 'C', false)", [lesson]);
    const a = await val<{ lessons: object[]; students: { name: string; progress: Record<string, object> }[] }>("select admin_lessons('A')");
    expect(a.lessons).toMatchObject([{ id: lesson, chapter_number: 8, visible: { A: true, B: true, C: false } }]);
    expect(a.students.map((s) => s.name)).toEqual(["Asha", "Chetan"]);
    expect(a.students[0].progress[lesson]).toMatchObject({ seen: 2, total: 3, label: "At 1", done: false });
    expect(a.students[1].progress).toEqual({});
  });
});
