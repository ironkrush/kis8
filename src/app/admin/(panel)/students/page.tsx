import { connection } from "next/server";
import { Students } from "@/components/admin/students";
import { asSection, requireAdmin } from "@/lib/admin";
import { must, serviceClient } from "@/lib/supabase/service";

async function load(section: string) {
  await connection();
  const rows = must(
    await serviceClient()
      .from("students")
      .select("id, name, section, roll_no, active, locked_until")
      .eq("section", section)
      .order("roll_no"),
  );
  const now = Date.now();
  return rows.map(({ locked_until, ...s }) => ({ ...s, locked: locked_until !== null && Date.parse(locked_until) > now }));
}

export default async function StudentsPage({ searchParams }: PageProps<"/admin/students">) {
  await requireAdmin();
  const section = asSection((await searchParams).section) ?? "A";
  return <Students students={await load(section)} section={section} />;
}
