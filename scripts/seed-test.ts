// Adds 6 invented students and one sample test. Test project only.
// Run: npm run seed:test
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import bcrypt from "bcryptjs";
import { generatePin } from "../src/lib/pin.ts";
import { questionFileSchema, toQuestionRow } from "../src/lib/question-file.ts";

if (process.env.KIS8_ENV !== "test") {
  console.error("Stopped: KIS8_ENV is not 'test'. Sample data must never go into the live project.");
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});
function ok<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}

const people = [
  ["A", 1, "Sample Asha"], ["A", 2, "Sample Bhavin"],
  ["B", 1, "Sample Charu"], ["B", 2, "Sample Dev"],
  ["C", 1, "Sample Esha"], ["C", 2, "Sample Farhan"],
] as const;
const withPins = people.map(([section, roll_no, name]) => ({ section, roll_no, name, pin: generatePin() }));
const rows = await Promise.all(
  withPins.map(async ({ pin, ...s }) => ({ ...s, pin_hash: await bcrypt.hash(pin, 10) })),
);
ok(await db.from("students").upsert(rows, { onConflict: "section,roll_no" }).select("id"));

const file = questionFileSchema.parse(
  JSON.parse(readFileSync(new URL("../supabase/seed/sample-test.json", import.meta.url), "utf8")),
);
const chapter = ok(
  await db.from("chapters").upsert(file.chapter, { onConflict: "number" }).select("id").single(),
);
for (const { questions, ...t } of file.tests) {
  const test = ok(
    await db.from("tests")
      .upsert({ ...t, chapter_id: chapter.id, status: "published" }, { onConflict: "chapter_id,number" })
      .select("id").single(),
  );
  const existing = ok(await db.from("questions").select("id").eq("test_id", test.id));
  if (existing.length === 0)
    ok(await db.from("questions").insert(questions.map((q, i) => toQuestionRow(q, test.id, i + 1))).select("id"));
  // Open for A and B. C stays closed so "test is closed" can be tried too.
  ok(await db.from("test_access").upsert(
    ["A", "B", "C"].map((section) => ({ test_id: test.id, section, is_open: section !== "C" })),
  ).select("section"));
}

writeFileSync("seed-pins.local.txt",
  withPins.map((s) => `8-${s.section}  roll ${s.roll_no}  PIN ${s.pin}  ${s.name}`).join("\n") + "\n");
console.log("Done. 6 students and 1 sample test added. PINs are in seed-pins.local.txt (not committed).");
