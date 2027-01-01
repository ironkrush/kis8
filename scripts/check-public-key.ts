// Proves the public key cannot read or write any table in the project in .env.local.
// Run: npm run check:public-key
const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const tables = ["admins", "students", "chapters", "tests", "questions", "test_access", "attempt_grants", "attempts", "answers", "student_pins", "attempt_leaves", "lessons", "lesson_access", "lesson_progress", "teacher_app", "teacher_tries", "student_seen", "homework", "fixed_mistakes"];
const headers = { apikey: key, "Content-Type": "application/json" };

const checks = tables.flatMap((t) => [
  { name: `read ${t}`, url: `${base}/${t}?select=*&limit=1`, init: { headers } },
  { name: `write ${t}`, url: `${base}/${t}`, init: { method: "POST", headers, body: "{}" } },
]);
const results = await Promise.all(
  checks.map(async ({ name, url, init }) => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
    const body = (await res.json().catch(() => null)) as { code?: string } | null;
    // 42501 is PostgreSQL's "permission denied". An empty list would not prove anything.
    return { name, pass: body?.code === "42501", detail: `${res.status} ${body?.code ?? ""}` };
  }),
);
for (const r of results) console.log(`${r.pass ? "blocked" : "NOT PROVEN"}  ${r.name}  (${r.detail})`);
if (results.some((r) => !r.pass)) process.exit(1);

export {};
