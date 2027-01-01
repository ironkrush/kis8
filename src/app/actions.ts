"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clearStudentSession, requireStudent, setStudentSession } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { PractiseReply } from "@/lib/types";

export type FormState = { error?: string };

const WRONG = "Roll number or PIN is not correct.";
// Compared when the roll number is unknown, so both cases take the same time.
const DUMMY_HASH = "$2b$10$hwXaj44PYnIgH6jEXnWyQ.FcqhWikMe5S46NHth1xXXXi/Hs5wci2";

const loginSchema = z.object({
  section: z.enum(["A", "B", "C"]),
  roll: z.coerce.number().int().min(1).max(999),
  pin: z.string().regex(/^\d{4}$/),
});

export async function login(_: FormState, form: FormData): Promise<FormState> {
  if (!form.get("section")) return { error: "Choose your section first." };
  const input = loginSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Enter your roll number and your 4-digit PIN." };

  const { section, roll, pin } = input.data;
  const [row] = await rpc<
    { student_id: string; pin_hash: string | null; session_version: number; locked_until: string | null; active: boolean }[]
  >("begin_login", { p_section: section, p_roll_no: roll });

  if (row?.locked_until) {
    const minutes = Math.max(1, Math.ceil((Date.parse(row.locked_until) - Date.now()) / 60_000));
    return {
      error: `Too many wrong tries. Wait ${minutes} ${minutes === 1 ? "minute" : "minutes"}, or ask your teacher to unlock you.`,
    };
  }
  const correct = await bcrypt.compare(pin, row?.pin_hash ?? DUMMY_HASH);
  if (!row || !correct) return { error: WRONG };

  // Only someone with the right PIN learns this.
  if (!row.active) return { error: "Your teacher has blocked this account. Please talk to your teacher." };

  await rpc("login_succeeded", { p_student: row.student_id });
  await setStudentSession(row.student_id, row.session_version);
  redirect("/home");
}

export async function logout() {
  await clearStudentSession();
  redirect("/");
}

const START_ERRORS: Record<string, string> = {
  not_open: "This test is not open for your section now. Ask your teacher.",
  no_attempts_left: "You have used all your attempts for this test.",
};

export async function startTest(testId: string, _: FormState): Promise<FormState> {
  void _;
  const student = await requireStudent();
  if (!z.uuid().safeParse(testId).success) return { error: START_ERRORS.not_open };
  const result = await rpc<{ attempt_id?: string; error?: string }>("start_attempt", {
    p_student: student.id,
    p_test: testId,
  });
  if (!result.attempt_id) return { error: START_ERRORS[result.error ?? ""] ?? "The test could not start. Try again." };
  // A fresh 60 minutes, so nobody is logged out in the middle of a test.
  await setStudentSession(student.id, student.session_version);
  redirect(`/attempt/${result.attempt_id}`);
}

/** One answer while practising mistakes. The correct answer leaves the server only after this. */
export async function practise(questionId: string, optionId: string): Promise<PractiseReply> {
  const student = await requireStudent();
  const input = z.object({ q: z.uuid(), o: z.string().max(5) }).safeParse({ q: questionId, o: optionId });
  if (!input.success) return { result: "invalid" };
  return rpc<PractiseReply>("practise_mistake", { p_student: student.id, p_question: input.data.q, p_option: input.data.o });
}
