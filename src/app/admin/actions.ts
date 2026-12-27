"use server";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authClient, isAdmin, requireAdmin } from "@/lib/admin";
import { adminEmail } from "@/lib/admin-email";
import { checkStudents, type StudentRow } from "@/lib/csv";
import { env } from "@/lib/env";
import { generatePin } from "@/lib/pin";
import { sealPin } from "@/lib/pin-box";
import { questionFileSchema, toQuestionRow } from "@/lib/question-file";
import { must, rpc, serviceClient } from "@/lib/supabase/service";

export type Reply = { ok?: string; error?: string };

const id = z.uuid();
const section = z.enum(["A", "B", "C"]);
const FAILED = "That did not work. Load the page again and retry.";
const done = (ok: string): Reply => {
  revalidatePath("/admin", "layout");
  return { ok };
};

// ------------------------------------------------------------ login

export async function adminLogin(_: Reply, form: FormData): Promise<Reply> {
  const input = z
    .object({ email: z.string().max(200).transform(adminEmail).pipe(z.email()), password: z.string().min(1).max(200) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Enter your email and password." };
  const client = await authClient();
  const { data, error } = await client.auth.signInWithPassword(input.data);
  if (error?.status === 429) return { error: "Too many tries. Wait a few minutes." };
  if (error || !data.user) return { error: "Email or password is not correct." };
  if (!(await isAdmin(data.user.id))) {
    await client.auth.signOut();
    return { error: "This account is not an admin. Add its user ID to the admins table first." };
  }
  redirect("/admin");
}

export async function adminLogout() {
  await (await authClient()).auth.signOut();
  redirect("/admin/login");
}

export async function changePassword(_: Reply, form: FormData): Promise<Reply> {
  await requireAdmin();
  const input = z
    .object({ current: z.string().min(1).max(200), next: z.string().min(12).max(72), again: z.string() })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "The new password needs 12 to 72 characters." };
  if (input.data.next !== input.data.again) return { error: "The two new passwords are not the same." };
  const client = await authClient();
  const { data } = await client.auth.getUser();
  const check = await client.auth.signInWithPassword({ email: data.user?.email ?? "", password: input.data.current });
  if (check.error) return { error: "The current password is not correct." };
  const { error } = await client.auth.updateUser({ password: input.data.next });
  if (error) return { error: "That password was not accepted. Try a longer or different one." };
  await client.auth.signOut({ scope: "others" });
  return { ok: "Password changed. Other devices have been logged out." };
}

// ------------------------------------------------------------ students

/** Makes a PIN for each id: a hash for logging in, and a sealed copy that only the server can open. */
const newPins = (ids: string[]) =>
  Promise.all(
    ids.map(async (id) => {
      const pin = generatePin();
      return { id, pin_hash: await bcrypt.hash(pin, 10), pin_cipher: sealPin(pin, id, env().PIN_ENCRYPTION_KEY) };
    }),
  );

async function insertStudents(students: StudentRow[]) {
  const pins = await newPins(students.map(() => randomUUID()));
  return serviceClient().rpc("add_students", { p_rows: students.map((s, i) => ({ ...s, ...pins[i] })) });
}

async function takenRolls() {
  const rows = must(await serviceClient().from("students").select("section, roll_no"));
  return new Set(rows.map((r) => `${r.section}-${r.roll_no}`));
}

export async function previewStudents(text: string) {
  await requireAdmin();
  return checkStudents(z.string().max(200_000).parse(text), await takenRolls());
}

/** Checks everything again, then adds all students or none. */
export async function importStudents(text: string): Promise<Reply> {
  await requireAdmin();
  const { students, errors } = checkStudents(z.string().max(200_000).parse(text), await takenRolls());
  if (errors.length) return { error: "The list has errors. Nothing was added." };
  const { error } = await insertStudents(students);
  if (error) return { error: "Nothing was added. Check the list and try again." };
  return done(`${students.length} students added. Their PINs are in the list.`);
}

const studentFields = z.object({
  section,
  roll_no: z.coerce.number().int().min(1).max(999),
  name: z.string().trim().min(1).max(100),
});

export async function addStudent(_: Reply, form: FormData): Promise<Reply> {
  await requireAdmin();
  const input = studentFields.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Fill in section, roll number and name." };
  const { error } = await insertStudents([input.data]);
  if (error)
    return { error: error.code === "23505" ? "That roll number is already used in this section." : FAILED };
  return done(`${input.data.name} added to 8-${input.data.section}. The PIN is in the list.`);
}

export async function editStudent(studentId: string, _: Reply, form: FormData): Promise<Reply> {
  await requireAdmin();
  const input = studentFields.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Fill in section, roll number and name." };
  const { error } = await serviceClient().from("students").update(input.data).eq("id", id.parse(studentId));
  if (error)
    return { error: error.code === "23505" ? "That roll number is already used in this section." : FAILED };
  return done("Saved.");
}

export async function setActive(studentId: string, active: boolean): Promise<Reply> {
  await requireAdmin();
  const db = serviceClient();
  const s = must(await db.from("students").select("session_version").eq("id", id.parse(studentId)).single());
  must(
    await db
      .from("students")
      .update({ active: z.boolean().parse(active), session_version: s.session_version + 1 })
      .eq("id", studentId)
      .select("id"),
  );
  return done(active ? "Student is active again." : "Student deactivated and logged out. Their marks are kept.");
}

export async function unlockStudent(studentId: string): Promise<Reply> {
  await requireAdmin();
  await rpc("login_succeeded", { p_student: id.parse(studentId) });
  return done("Unlocked. The student can try again now.");
}

/** New PINs for one student, or for every active student in a section. Ends their sessions. */
export async function resetPins(target: { studentId: string } | { section: string }): Promise<Reply> {
  await requireAdmin();
  const query = serviceClient().from("students").select("id");
  const rows = must(
    await ("studentId" in target
      ? query.eq("id", id.parse(target.studentId))
      : query.eq("section", section.parse(target.section)).eq("active", true)),
  );
  if (rows.length === 0) return { error: "There are no students to reset." };
  await rpc("set_pins", { p_rows: await newPins(rows.map((r) => r.id)) });
  return done(rows.length === 1 ? "New PIN made." : `${rows.length} new PINs made.`);
}

export async function grantAttempt(studentId: string, testId: string): Promise<Reply> {
  await requireAdmin();
  await rpc("grant_attempt", { p_student: id.parse(studentId), p_test: id.parse(testId) });
  return done("One more attempt given.");
}

const ALLOW: Record<string, string> = {
  answers_shown: "This section can already see the answers, so the test cannot go on.",
  other_test: "This student is taking another test now.",
};

/** Clears a student's warnings. A test that was stopped for leaving goes on with the time it had left. */
export async function allowContinue(attemptId: string): Promise<Reply> {
  await requireAdmin();
  const result = await rpc<string>("allow_continue", { p_attempt: id.parse(attemptId) });
  return result === "ok" ? done("Done.") : { error: ALLOW[result] ?? "This test is already finished." };
}

// ------------------------------------------------------------ tests

function checkQuestions(text: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(z.string().max(900_000).parse(text));
  } catch {
    return { errors: ["This is not a valid JSON file."] };
  }
  const result = questionFileSchema.safeParse(raw);
  if (result.success) return { file: result.data, errors: [] };
  return {
    errors: result.error.issues.slice(0, 50).map((issue) => {
      const [, t, , q, ...rest] = issue.path;
      const place = [
        typeof t === "number" && `Test ${t + 1} in the file`,
        typeof q === "number" && `question ${q + 1}`,
        (typeof q === "number" ? rest : issue.path.filter((p) => typeof p === "string")).join(" "),
      ].filter(Boolean);
      return `${place.join(", ")}: ${issue.message}`;
    }),
  };
}

export async function previewQuestions(text: string) {
  await requireAdmin();
  return checkQuestions(text);
}

export async function importQuestions(text: string): Promise<Reply> {
  await requireAdmin();
  const { file } = checkQuestions(text);
  if (!file) return { error: "The file has errors. Nothing was imported." };
  const { data, error } = await serviceClient().rpc("import_tests", {
    p_file: {
      chapter: file.chapter,
      tests: file.tests.map((t) => ({ ...t, questions: t.questions.map((q, i) => toQuestionRow(q, "", i + 1)) })),
    },
  });
  if (error)
    // P0001 and 23001 are raised by our own database rules, with a message written for the teacher.
    return { error: `Nothing was imported. ${["P0001", "23001"].includes(error.code) ? error.message : ""}` };
  return done(`${data} ${data === 1 ? "test" : "tests"} imported as drafts.`);
}

export async function setStatus(testId: string, status: "draft" | "published"): Promise<Reply> {
  await requireAdmin();
  const next = z.enum(["draft", "published"]).parse(status);
  must(await serviceClient().from("tests").update({ status: next }).eq("id", id.parse(testId)).select("id"));
  return done(
    next === "published" ? "Published. Now open it for a section below." : "Moved to draft. Students cannot start it.",
  );
}

export async function deleteTest(testId: string): Promise<Reply> {
  await requireAdmin();
  const { error } = await serviceClient().from("tests").delete().eq("id", id.parse(testId));
  if (error) return { error: "This test has attempts, so it cannot be deleted." };
  revalidatePath("/admin", "layout");
  redirect("/admin/tests");
}

const accessSchema = z.object({
  is_open: z.boolean(),
  attempts_allowed: z.number().int().min(1).max(20),
});

export async function saveAccess(
  testId: string,
  sectionName: string,
  values: z.infer<typeof accessSchema>,
): Promise<Reply> {
  await requireAdmin();
  const row = { test_id: id.parse(testId), section: section.parse(sectionName), ...accessSchema.parse(values) };
  // Opening a test again hides its answers.
  const hide = row.is_open ? { answers_released: false } : {};
  must(await serviceClient().from("test_access").upsert({ ...row, ...hide }).select("section"));
  return done(`8-${row.section} saved.`);
}

export async function showAnswers(testId: string, sectionName: string, show: boolean): Promise<Reply> {
  await requireAdmin();
  const name = section.parse(sectionName);
  await rpc("finalise_expired");
  const busy = await rpc<number>("release_answers", { p_test: id.parse(testId), p_section: name, p_show: z.boolean().parse(show) });
  if (busy > 0)
    return { error: `${busy} ${busy === 1 ? "student is" : "students are"} still taking this test in 8-${name}. Wait until they finish.` };
  return done(show ? `8-${name} can see the answers now.` : `Answers hidden from 8-${name}.`);
}

export async function changeAnswer(questionId: string, optionId: string): Promise<Reply> {
  await requireAdmin();
  const changed = await rpc<number>("change_correct_option", {
    p_question: id.parse(questionId),
    p_option: z.enum(["a", "b", "c", "d"]).parse(optionId),
  });
  return done(`Correct answer changed. Marks checked again for ${changed} ${changed === 1 ? "attempt" : "attempts"}.`);
}

// ------------------------------------------------------------ lessons

export async function showLesson(lessonId: string, to: string, visible: boolean): Promise<Reply> {
  await requireAdmin();
  const row = { lesson_id: id.parse(lessonId), section: section.parse(to), visible: z.boolean().parse(visible) };
  const { error } = await serviceClient().from("lesson_access").upsert(row);
  return error ? { error: FAILED } : done(visible ? `8-${row.section} can see it now.` : `Hidden from 8-${row.section}.`);
}
