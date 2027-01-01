import "server-only";
import { rpc } from "@/lib/supabase/service";

export type Marks = {
  tests: { id: string; number: number; title: string; total: number }[];
  students: {
    id: string;
    name: string;
    roll_no: number;
    active: boolean;
    scores: Record<string, { best: number | null; unfinished: number | null; in_progress: boolean }>;
  }[];
};

export async function getMarks(section: string, chapterId: string) {
  await rpc("finalise_expired");
  return rpc<Marks>("admin_marks", { p_section: section, p_chapter: chapterId });
}
