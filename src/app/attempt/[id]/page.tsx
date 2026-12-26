import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { TestRunner } from "@/components/test-runner";
import { requireStudent } from "@/lib/student";
import { rpc } from "@/lib/supabase/service";
import type { AttemptView } from "@/lib/types";

export const metadata: Metadata = { title: "Test" };

// Outside the (student) layout on purpose: no Log out button during a test.
export default async function AttemptPage({ params }: PageProps<"/attempt/[id]">) {
  const { id } = await params;
  const student = await requireStudent();
  if (!z.uuid().safeParse(id).success) notFound();
  await rpc("finalise_expired", { p_student: student.id });
  const view = await rpc<AttemptView | null>("attempt_view", { p_student: student.id, p_attempt: id });
  if (!view) notFound();
  if (view.status !== "in_progress") redirect(`/attempt/${id}/result`);
  return <TestRunner view={view} who={`8-${student.section} ${student.roll_no} ${student.name}`} />;
}
