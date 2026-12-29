import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { env } from "@/lib/env";
import { must, rpc, serviceClient } from "@/lib/supabase/service";
import { createToken, readToken } from "@/lib/token";

const COOKIE = "kis8_student";
export type Student = { id: string; name: string; section: string; roll_no: number; session_version: number };

/** Session cookie: gone when the browser closes, and refused after 60 minutes. */
export async function setStudentSession(id: string, version: number) {
  (await cookies()).set(COOKIE, createToken(id, version, env().STUDENT_SESSION_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export async function clearStudentSession() {
  (await cookies()).delete(COOKIE);
}

/** The logged-in student, checked against the database on every request. */
export const getStudent = cache(async (): Promise<Student | null> => {
  const token = readToken((await cookies()).get(COOKIE)?.value, env().STUDENT_SESSION_SECRET);
  if (!token) return null;
  const { data, error } = await serviceClient()
    .from("students")
    .select("id, name, section, roll_no, session_version, student_seen (last_at)")
    .eq("id", token.sid)
    .eq("active", true)
    .eq("session_version", token.ver)
    .maybeSingle();
  if (error) must({ data, error });
  if (!data) return null;
  const { student_seen, ...student } = data;
  const seen = (student_seen as unknown as { last_at: string } | null)?.last_at;
  // For the teacher's Activity page. Written at most once a minute, after the student has their answer.
  if (!seen || Date.now() - Date.parse(seen) > 60_000) after(() => rpc("mark_seen", { p_student: student.id }));
  return student;
});

export async function requireStudent(): Promise<Student> {
  return (await getStudent()) ?? redirect("/");
}
