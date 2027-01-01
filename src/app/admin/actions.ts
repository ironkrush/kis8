"use server";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { encode } from "uqr";
import { z } from "zod";
import { authClient, requireAdmin } from "@/lib/admin";
import { checkStudents, type StudentRow } from "@/lib/csv";
import { env } from "@/lib/env";
import { fromBox } from "@/lib/homework";
import { generatePin } from "@/lib/pin";
import { questionFileSchema, toQuestionRow } from "@/lib/question-file";
import { seal, unseal } from "@/lib/seal";
import { must, rpc, serviceClient } from "@/lib/supabase/service";
import { appSince, connectApp, isPasswordOf, loggedIn, openSession, openWithPassword, tooMany, whoHasCode } from "@/lib/teacher-login";
import { base32, matchStep, newSecret } from "@/lib/totp";

export type Reply = { ok?: string; error?: string };

const id = z.uuid();
const section = z.enum(["A", "B", "C"]);
const FAILED = "That did not work. Load the page again and retry.";
const done = (ok: string): Reply => {
  revalidatePath("/admin", "layout");
  return { ok };
};

// ------------------------------------------------------------ login

const typed = (form: FormData, name: string) => String(form.get(name) ?? "").trim().slice(0, 200);
const digits = (form: FormData) => typed(form, "code").replace(/\s/g, "");
const WRONG_CODE = "That code is not correct, or it was used already. Wait for the next one.";

export async function loginWithCode(_: Reply, form: FormData): Promise<Reply> {
  const code = digits(form);
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6 digits from your app." };
  const wait = await tooMany();
  if (wait) return { error: `${wait} Or use your backup code.` };
  const userId = await whoHasCode(code);
  if (!userId) return { error: WRONG_CODE };
  await openSession(userId);
  await loggedIn();
  redirect("/admin");
}

export async function loginWithPassword(_: Reply, form: FormData): Promise<Reply> {
  const password = typed(form, "password");
  if (!password) return { error: "Type it in first." };
  const app = await appSince();
  // A backup code is too long to guess, so wrong tries by others never block it.
  const wait = app ? null : await tooMany();
  if (wait) return { error: wait };
  const result = await openWithPassword(password);
  if (result === "busy") return { error: "Too many tries. Wait a few minutes." };
  if (result === "wrong") return { error: app ? "That backup code is not correct." : "That password is not correct." };
  await loggedIn();
  redirect("/admin");
}

export async function adminLogout() {
  await (await authClient()).auth.signOut({ scope: "local" });
  redirect("/admin/login");
}

export type AppSetup = { error?: string; setup?: { path: string; size: number; key: string; sealed: string } };
const setupSeal = (userId: string) => `teacher-setup:${userId}`;

/** Shows a new QR code. Asks for proof first, so nobody can connect their own phone to a computer left open. */
export async function startApp(_: AppSetup, form: FormData): Promise<AppSetup> {
  const { id: userId } = await requireAdmin();
  const proof = typed(form, "proof");
  const wait = await tooMany();
  if (wait) return { error: wait };
  const code = proof.replace(/\s/g, "");
  const connected = await appSince(userId);
  const ok = connected && /^\d{6}$/.test(code) ? await whoHasCode(code, userId) : await isPasswordOf(userId, proof);
  if (!ok) return { error: connected ? "That code is not correct, or it was used already." : "That password is not correct." };
  await loggedIn();
  const secret = newSecret();
  const key = base32(secret);
  const { data, size } = encode(`otpauth://totp/Kizbo:Teacher?secret=${key}&issuer=Kizbo`, { border: 2 });
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  const sealed = seal(`${Date.now() + 15 * 60_000}.${secret.toString("base64url")}`, setupSeal(userId), env().PIN_ENCRYPTION_KEY);
  return { setup: { path, size, key: key.match(/.{4}/g)!.join(" "), sealed } };
}

/** The app is connected only after it has shown a correct code. */
export async function finishApp(_: { error?: string; backup?: string }, form: FormData): Promise<{ error?: string; backup?: string }> {
  const { id: userId } = await requireAdmin();
  const [until, secret] = (unseal(typed(form, "sealed"), setupSeal(userId), env().PIN_ENCRYPTION_KEY) ?? "").split(".");
  if (!secret || Number(until) < Date.now()) return { error: "This took too long. Load the page again and start over." };
  const bytes = Buffer.from(secret, "base64url");
  const step = matchStep(bytes, digits(form));
  if (!step) return { error: "That code is not correct. Check that you scanned this QR code, then type the newest code." };
  return { backup: await connectApp(userId, bytes, step) };
}

// ------------------------------------------------------------ students

/** Makes a PIN for each id: a hash for logging in, and a sealed copy that only the server can open. */
const newPins = (ids: string[]) =>
  Promise.all(
    ids.map(async (id) => {
      const pin = generatePin();
      return { id, pin_hash: await bcrypt.hash(pin, 10), pin_cipher: seal(pin, id, env().PIN_ENCRYPTION_KEY) };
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

/** Blocks students, or lets them back in. `onlyIdle` leaves out anyone who has started since the page was loaded. */
export async function setBlocked(studentIds: string[], blocked: boolean, onlyIdle = false): Promise<Reply> {
  await requireAdmin();
  const students = z.array(id).min(1).max(500).parse(studentIds);
  const changed = await rpc<number>("set_active", {
    p_students: students,
    p_active: !z.boolean().parse(blocked),
    p_only_idle: z.boolean().parse(onlyIdle),
  });
  const who = `${changed} ${changed === 1 ? "student" : "students"}`;
  const left = students.length - changed;
  return done(
    `${who} ${blocked ? "blocked" : "unblocked"}.` + (onlyIdle && left > 0 ? ` ${left} left out, because they have started now.` : ""),
  );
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

/** One more attempt for every test the student did not get to finish. */
export async function secondChance(studentId: string): Promise<Reply> {
  await requireAdmin();
  const given = await rpc<{ title: string; open: boolean }[]>("second_chance", { p_student: id.parse(studentId) });
  if (given.length === 0) return { error: "Nothing to give: this student can already start again." };
  const closed = given.filter((t) => !t.open).map((t) => t.title);
  return done(`One more attempt for ${given.map((t) => t.title).join("; ")}.` + (closed.length ? ` Open it as a class test when you want it done: ${closed.join("; ")}.` : ""));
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

const accessSchema = z.union([
  z.strictObject({ is_open: z.boolean() }),
  z.strictObject({ attempts_allowed: z.number().int().min(1).max(20) }),
]);
/** A class test without a closing time. Opening a test again hides its answers. */
const OPEN = { is_open: true, answers_released: false, mode: "class", closes_at: null };
const LOCKED = { is_open: false, closes_at: null };

export async function saveAccess(
  testId: string,
  sectionName: string,
  values: z.infer<typeof accessSchema>,
): Promise<Reply> {
  await requireAdmin();
  const change = accessSchema.parse(values);
  const row = { test_id: id.parse(testId), section: section.parse(sectionName) };
  const update = "is_open" in change ? (change.is_open ? OPEN : LOCKED) : change;
  const rows = must(await serviceClient().from("test_access").update(update).match(row).select("section"));
  return rows.length ? done(`8-${row.section} saved.`) : { error: FAILED };
}

const openSchema = z.object({
  sections: z.array(section).min(1),
  mode: z.enum(["class", "practice"]),
  minutes: z.number().int().min(5).max(600).nullable(),
});

/** Opens a test as a class test, for some minutes or until it is locked, or as home practice. */
export async function openTest(testId: string, values: z.infer<typeof openSchema>): Promise<Reply> {
  await requireAdmin();
  const input = openSchema.safeParse(values);
  if (!input.success) return { error: "Choose at least one section." };
  const { sections, mode, minutes } = input.data;
  const closes_at = mode === "class" && minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
  // In home practice the answers may stay visible. In a class test they never are.
  const change = mode === "class" ? { ...OPEN, closes_at } : { is_open: true, mode, closes_at };
  const rows = must(await serviceClient().from("test_access").update(change).eq("test_id", id.parse(testId)).in("section", sections).select("section"));
  if (rows.length === 0) return { error: FAILED };
  return done(`Open for ${sections.map((s) => `8-${s}`).join(", ")} ${mode === "class" ? "as a class test" : "as home practice"}.`);
}

/** One button for all sections. A student who is already taking the test can finish it. */
export async function openForAll(testId: string, open: boolean): Promise<Reply> {
  await requireAdmin();
  const is_open = z.boolean().parse(open);
  await rpc("finalise_expired"); // locks what has run out of time, so that it opens again below
  const query = serviceClient().from("test_access").update(is_open ? OPEN : LOCKED).eq("test_id", id.parse(testId));
  // A section that is open already keeps its closing time, or stays home practice.
  const rows = must(await (is_open ? query.eq("is_open", false) : query).select("section"));
  if (rows.length === 0) return { error: FAILED };
  return done(is_open ? "Open for all sections." : "Locked for all sections.");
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

// ------------------------------------------------------------ homework

const homeworkSchema = z.object({
  what: z.string().regex(/^(lesson|test):[0-9a-f-]{36}$/),
  sections: z.array(section).min(1),
  due: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/),
});

export async function setHomework(_: Reply, form: FormData): Promise<Reply> {
  await requireAdmin();
  const input = homeworkSchema.safeParse({ what: form.get("what"), sections: form.getAll("section"), due: form.get("due") });
  if (!input.success) return { error: "Choose a lesson or test, at least one section, and the day and time." };
  const due = fromBox(input.data.due);
  if (!(due.getTime() > Date.now())) return { error: "The day and time must be later than now." };
  const [kind, what] = input.data.what.split(":");
  const opened = await rpc<number>("set_homework", {
    p_sections: input.data.sections,
    p_lesson: kind === "lesson" ? id.parse(what) : null,
    p_test: kind === "test" ? id.parse(what) : null,
    p_due: due.toISOString(),
  });
  return done("Homework set." + (opened ? " The test was locked, so it is open as home practice now." : ""));
}

export async function deleteHomework(homeworkId: string): Promise<Reply> {
  await requireAdmin();
  must(await serviceClient().from("homework").delete().eq("id", id.parse(homeworkId)).select("id"));
  return done("Removed.");
}
