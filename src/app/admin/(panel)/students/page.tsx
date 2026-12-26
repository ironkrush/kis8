import { connection } from "next/server";
import { Students } from "@/components/admin/students";
import { asSection, requireAdmin } from "@/lib/admin";
import { env } from "@/lib/env";
import { openPin } from "@/lib/pin-box";
import { must, serviceClient } from "@/lib/supabase/service";

async function load(section: string) {
  await connection();
  const rows = must(
    await serviceClient()
      .from("students")
      .select("id, name, section, roll_no, active, locked_until, student_pins (pin_cipher)")
      .eq("section", section)
      .order("roll_no"),
  );
  const now = Date.now();
  return rows.map(({ locked_until, student_pins, ...s }) => {
    const sealed = (student_pins as unknown as { pin_cipher: string } | null)?.pin_cipher;
    return {
      ...s,
      locked: locked_until !== null && Date.parse(locked_until) > now,
      pin: sealed ? openPin(sealed, s.id, env().PIN_ENCRYPTION_KEY) : null,
    };
  });
}

export default async function StudentsPage({ searchParams }: PageProps<"/admin/students">) {
  await requireAdmin();
  const section = asSection((await searchParams).section) ?? "A";
  return <Students key={section} students={await load(section)} section={section} />;
}
