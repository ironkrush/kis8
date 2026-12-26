import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/lib/env";
import { must, serviceClient } from "@/lib/supabase/service";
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
    .select("id, name, section, roll_no, session_version")
    .eq("id", token.sid)
    .eq("active", true)
    .eq("session_version", token.ver)
    .maybeSingle();
  return error ? must({ data, error }) : data;
});

export async function requireStudent(): Promise<Student> {
  return (await getStudent()) ?? redirect("/");
}
