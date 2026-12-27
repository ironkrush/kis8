import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LessonFrame } from "@/components/lesson-frame";
import { requireAdmin } from "@/lib/admin";
import { must, serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Lesson" };

// Outside the panel, so that the lesson gets the whole screen of the projector.
export default async function TeachPage({ params }: PageProps<"/admin/lesson/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const lesson = must<{ title: string } | null>(
    await serviceClient().from("lessons").select("title").eq("id", id).maybeSingle(),
  );
  if (!lesson) notFound();
  return <LessonFrame id={id} title={lesson.title} back="/admin/lessons" src={`/api/admin/lessons/${id}`} track={false} />;
}
