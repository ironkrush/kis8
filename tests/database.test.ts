// Runs the real migration files on a PostgreSQL inside this process.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { newDatabase } from "./new-database";

const tables = ["admins", "students", "chapters", "tests", "questions", "test_access", "attempt_grants", "attempts", "answers", "student_pins", "attempt_leaves", "lessons", "lesson_access", "lesson_progress"];
// The teacher's login, and visits: not even a signed-in admin can read these from the browser.
const serverOnly = ["teacher_app", "teacher_tries", "student_seen", "homework", "fixed_mistakes"];
const adminId = "00000000-0000-0000-0000-00000000000a";
const strangerId = "00000000-0000-0000-0000-00000000000b";
const hash = "$2b$10$notarealhashjustfortests";
let db: PGlite;
let ids: { student: string; test: string; question: string; attempt: string };

/** Runs one statement as a Supabase role, then undoes it. */
async function as(role: string, sql: string, uid = "") {
  await db.exec("begin");
  try {
    await db.query("select set_config('test.uid', $1, true)", [uid]);
    await db.exec(`set local role ${role}`);
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("rollback");
  }
}
const one = async (sql: string) => ((await db.query<{ id: string }>(sql)).rows[0].id);

beforeAll(async () => {
  db = await newDatabase();
  await db.exec(`insert into auth.users values ('${adminId}'), ('${strangerId}'); insert into admins values ('${adminId}')`);
  const student = await one(`insert into students (name, section, roll_no, pin_hash) values ('S', 'A', 1, '${hash}') returning id`);
  const chapter = await one(`insert into chapters (number, title) values (5, 'C') returning id`);
  const test = await one(`insert into tests (chapter_id, number, title, level) values ('${chapter}', 1, 'T', 'easy') returning id`);
  const question = await one(`insert into questions (test_id, position, type, prompt, options, correct_option_id)
    values ('${test}', 1, 'true_false', 'Q', '[{"id":"a","text":"True"},{"id":"b","text":"False"}]', 'a') returning id`);
  const attempt = await one(`insert into attempts (student_id, test_id, attempt_no, deadline_at, question_order, option_order)
    values ('${student}', '${test}', 1, now() + interval '15 minutes', '[]', '{}') returning id`);
  await db.exec(`insert into answers (attempt_id, question_id, selected_option_id) values ('${attempt}', '${question}', 'a');
    insert into test_access (test_id, section) values ('${test}', 'A');
    insert into attempt_leaves (attempt_id, id, reason) values ('${attempt}', '${attempt}', 'tab');
    insert into attempt_grants (student_id, test_id) values ('${student}', '${test}');
    insert into student_pins (student_id, pin_cipher) values ('${student}', 'v1.x')`);
  const lesson = await one(`insert into lessons (chapter_id, slug, title, html) values ('${chapter}', 'l', 'L', '<p>') returning id`);
  await db.exec(`insert into lesson_access values ('${lesson}', 'A', true);
    insert into lesson_progress (student_id, lesson_id) values ('${student}', '${lesson}')`);
  ids = { student, test, question, attempt };
});

describe("access", () => {
  it("covers every table, all with row level security", async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace");
    expect(rows.map((r) => r.relname).sort()).toEqual([...tables, ...serverOnly].sort());
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });

  it.each(serverOnly)("only the server can read %s", async (t) => {
    await expect(as("anon", `select * from ${t}`)).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", `select * from ${t}`, adminId)).rejects.toThrow(/permission denied/);
  });
  it("teacher codes: 5 wrong tries lock for 15 minutes, then 30, and only that computer", async () => {
    const tryIt = async (d: string) => (await db.query<{ n: number }>("select teacher_try($1) n", [d])).rows[0].n;
    for (let i = 0; i < 5; i++) expect(await tryIt("new")).toBe(0);
    expect(await tryIt("new")).toBeGreaterThan(890);
    expect(await tryIt("known")).toBe(0);
    await db.query("update teacher_tries set locked_until = now() - interval '1 second' where device = 'new'");
    for (let i = 0; i < 5; i++) expect(await tryIt("new")).toBe(0);
    expect(await tryIt("new")).toBeGreaterThan(1790);
    await db.query("truncate teacher_tries");
  });
  it.each(tables)("public key can do nothing with %s", async (t) => {
    for (const sql of [`select * from ${t}`, `insert into ${t} default values`, `delete from ${t}`, `truncate ${t} cascade`])
      await expect(as("anon", sql)).rejects.toThrow(/permission denied/);
  });

  it.each(tables)("a signed-in user who is not an admin sees nothing in %s", async (t) => {
    expect(await as("authenticated", `select 1 from ${t}`, strangerId)).toHaveLength(0);
  });

  it.each(tables)("an admin can read %s but not change it directly", async (t) => {
    expect(await as("authenticated", `select 1 from ${t}`, adminId)).toHaveLength(1);
    await expect(as("authenticated", `delete from ${t}`, adminId)).rejects.toThrow(/permission denied/);
  });

  it("never lets the browser read PIN hashes, even for an admin", async () => {
    await expect(as("authenticated", "select pin_hash from students", adminId)).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", "select pin_cipher from student_pins", adminId)).rejects.toThrow(/permission denied/);
    expect(await as("authenticated", "select student_id, updated_at from student_pins", adminId)).toHaveLength(1);
  });

  it("lets the server key read and write", async () => {
    expect(await as("service_role", "update students set name = 'X' returning pin_hash")).toHaveLength(1);
  });

  it("does not let browser roles run functions added later", async () => {
    await db.exec("create function public.later() returns int language sql as 'select 1'");
    await expect(as("anon", "select public.later()")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", "select public.later()", adminId)).rejects.toThrow(/permission denied/);
    expect(await as("service_role", "select public.later()")).toHaveLength(1);
    await db.exec("drop function public.later()");
  });

  it("does not let browser roles run any KIS8 function", async () => {
    const { rows } = await db.query<{ proname: string }>(`select proname from pg_proc
      where pronamespace = 'public'::regnamespace
        and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))`);
    expect(rows).toEqual([]);
  });

  it("publishes only attempts and PIN changes for live updates", async () => {
    const { rows } = await db.query("select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1");
    expect(rows).toEqual([{ tablename: "attempts" }, { tablename: "student_pins" }]);
  });
});

describe("data rules", () => {
  it("allows one attempt in progress per student", async () => {
    await expect(as("service_role", `insert into attempts (student_id, test_id, attempt_no, deadline_at, question_order, option_order)
      values ('${ids.student}', '${ids.test}', 2, now() + interval '1 minute', '[]', '{}')`)).rejects.toThrow(/one_attempt_in_progress/);
  });
  it("refuses a plain PIN", async () => {
    await expect(as("service_role", "insert into students (name, section, roll_no, pin_hash) values ('P', 'B', 1, '4827')"))
      .rejects.toThrow(/pin_hash/);
  });
  it("refuses a correct answer that is not an option, or the wrong number of options", async () => {
    await expect(as("service_role", "update questions set correct_option_id = 'z'")).rejects.toThrow(/correct_option_exists/);
    await expect(as("service_role", "update questions set type = 'mcq'")).rejects.toThrow(/options_count/);
  });
  it("refuses a finished attempt without a score", async () => {
    await expect(as("service_role", "update attempts set status = 'submitted'")).rejects.toThrow(/finished_has_result/);
  });
  it("keeps the question set fixed after an attempt, but allows correcting the answer", async () => {
    await expect(as("service_role", "delete from questions")).rejects.toThrow(/already has attempts/);
    await expect(as("service_role", `insert into questions (test_id, position, type, prompt, options, correct_option_id)
      select test_id, 2, type, prompt, options, correct_option_id from questions`)).rejects.toThrow(/already has attempts/);
    expect(await as("service_role", "update questions set correct_option_id = 'b' returning id")).toHaveLength(1);
  });
  it("does not delete a student or test that has marks", async () => {
    await expect(as("service_role", "delete from students")).rejects.toThrow(/foreign key/);
    await expect(as("service_role", "delete from tests")).rejects.toThrow();
  });
});
