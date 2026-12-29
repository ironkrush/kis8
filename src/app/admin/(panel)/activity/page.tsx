import type { Metadata } from "next";
import { ActivityBoard } from "@/components/admin/activity-board";
import { type Activity, findPartners } from "@/lib/activity";
import { requireAdmin } from "@/lib/admin";
import type { AnswerSheet } from "@/lib/fair-play";
import { rpc } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage() {
  await requireAdmin();
  await rpc("finalise_expired");
  const [activity, sheets] = await Promise.all([rpc<Activity>("admin_activity"), rpc<AnswerSheet[]>("admin_wrong_answers")]);
  return <ActivityBoard initial={activity} partners={findPartners(sheets)} />;
}
