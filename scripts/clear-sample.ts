// Removes what seed-test.ts added: the "Sample ..." students and chapter 99.
// Run: npm run clear:sample
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});
function ok<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}
const title = "Sample chapter (practice only)";
const names = ["Asha", "Bhavin", "Charu", "Dev", "Esha", "Farhan"].map((n) => `Sample ${n}`);

const chapters = ok(await db.from("chapters").select("id, tests (id)").eq("number", 99).eq("title", title));
const students = ok(await db.from("students").select("id").in("name", names));
for (const test of chapters.flatMap((c) => c.tests)) {
  ok(await db.from("attempts").delete().eq("test_id", test.id).select("id"));
  ok(await db.from("tests").delete().eq("id", test.id).select("id"));
}
for (const c of chapters) ok(await db.from("chapters").delete().eq("id", c.id).select("id"));
for (const s of students) {
  ok(await db.from("attempts").delete().eq("student_id", s.id).select("id"));
  ok(await db.from("students").delete().eq("id", s.id).select("id"));
}
console.log(`Removed ${students.length} sample students and ${chapters.length} sample chapter.`);
