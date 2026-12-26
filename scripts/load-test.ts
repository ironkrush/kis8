// 40 invented students log in, start, answer and submit the same test at the same time.
// Run: npm run load-test -- https://your-site   (default http://localhost:3000)
// Uses the database in .env.local and removes everything it adds. Refuses to run on live data.
import { createClient } from "@supabase/supabase-js";
import bcrypt from "bcryptjs";

if (process.env.KIS8_ENV !== "test") {
  console.error("Stopped: KIS8_ENV is not 'test'.");
  process.exit(1);
}
const site = process.argv[2] ?? "http://localhost:3000";
const COUNT = 40, FIRST_ROLL = 801, CHAPTER = 97, PIN = "7306";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
function ok<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}
const timings: Record<string, number[]> = {};
async function call(name: string, path: string, init: RequestInit = {}, expected = 200) {
  const from = performance.now();
  const res = await fetch(site + path, { redirect: "manual", ...init, signal: AbortSignal.timeout(30_000) }).catch((e) => {
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    throw new Error(`${name}: ${cause?.code ?? cause?.message ?? e} after ${Math.round(performance.now() - from)} ms`);
  });
  const text = await res.text();
  (timings[name] ??= []).push(performance.now() - from);
  if (res.status !== expected) throw new Error(`${name}: got ${res.status}, expected ${expected}`);
  return { res, text };
}
/** Sends a page's form the way a browser without JavaScript would. */
function formData(html: string, values: Record<string, string>) {
  const form = new FormData();
  const decode = (s: string) => s.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const body = html.slice(html.lastIndexOf("<form"), html.lastIndexOf("</form>"));
  for (const [tag] of body.matchAll(/<input type="hidden"[^>]*>/g))
    form.append(decode(/name="([^"]*)"/.exec(tag)![1]), decode(/value="([^"]*)"/.exec(tag)?.[1] ?? ""));
  for (const [k, v] of Object.entries(values)) form.append(k, v);
  return form;
}

async function cleanUp() {
  const chapter = ok(await db.from("chapters").select("id, tests (id)").eq("number", CHAPTER));
  for (const t of chapter.flatMap((c) => c.tests)) {
    ok(await db.from("attempts").delete().eq("test_id", t.id).select("id"));
    ok(await db.from("tests").delete().eq("id", t.id).select("id"));
  }
  ok(await db.from("chapters").delete().eq("number", CHAPTER).select("id"));
  ok(await db.from("students").delete().gte("roll_no", FIRST_ROLL).lt("roll_no", FIRST_ROLL + COUNT).select("id"));
}

async function oneStudent(roll: number, testId: string) {
  const origin = { origin: site };
  const home = await call("open login", "/");
  const login = await call("login", "/", { method: "POST", headers: origin, body: formData(home.text, { section: "C", roll: String(roll), pin: PIN }) }, 303);
  let cookie = login.res.headers.getSetCookie()[0].split(";")[0];
  const rules = await call("open test", `/test/${testId}`, { headers: { cookie } });
  const start = await call("start", `/test/${testId}`, { method: "POST", headers: { ...origin, cookie }, body: formData(rules.text, {}) }, 303);
  cookie = start.res.headers.getSetCookie()[0]?.split(";")[0] ?? cookie;
  const path = new URL(start.res.headers.get("location")!, site).pathname;
  const page = await call("open questions", path, { headers: { cookie } });
  if (/ZZSECRET|correct_option/.test(page.text)) throw new Error("An answer leaked");
  const id = path.split("/").pop()!;
  const questions = ok(await db.from("questions").select("id").eq("test_id", testId));
  const post = (name: string, action: string, body: object) =>
    call(name, `/api/attempts/${id}/${action}`, { method: "POST", headers: { ...origin, cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const runner = crypto.randomUUID();
  await post("take over", "watch", { runner, open: true });
  for (const q of questions) await post("save answer", "answers", { runner, answers: [{ question_id: q.id, option_id: "a" }] });
  await Promise.all([1, 2].map(() => post("submit", "submit", { runner, answers: [], auto: false })));
  const result = await call("result", `${path}/result`, { headers: { cookie } });
  if (!/15<!-- --> \/ <!-- -->15|15 \/ 15/.test(result.text)) throw new Error("Wrong score");
}

await cleanUp();
let failed = 0;
try {
  const pin_hash = await bcrypt.hash(PIN, 10);
  ok(await db.from("students").insert(Array.from({ length: COUNT }, (_, i) => ({ name: `Load ${i + 1}`, section: "C", roll_no: FIRST_ROLL + i, pin_hash }))).select("id"));
  const options = ["w", "x", "y", "z"].map((text, i) => ({ id: "abcd"[i], text }));
  ok(await db.rpc("import_tests", { p_file: { chapter: { number: CHAPTER, title: "Load test" }, tests: [{ number: 1, title: "Load", level: "easy", duration_minutes: 15,
    questions: Array.from({ length: 15 }, (_, i) => ({ position: i + 1, type: "mcq", prompt: `Q${i + 1}`, options, correct_option_id: "a", explanation: "ZZSECRET" })) }] } }));
  const test = ok(await db.from("tests").update({ status: "published" }).eq("title", "Load").select("id").single());
  ok(await db.from("test_access").update({ is_open: true }).eq("test_id", test.id).select("section"));

  const from = performance.now();
  const results = await Promise.allSettled(Array.from({ length: COUNT }, (_, i) => oneStudent(FIRST_ROLL + i, test.id)));
  const seconds = ((performance.now() - from) / 1000).toFixed(1);
  const errors = results.filter((r) => r.status === "rejected").map((r) => String(r.reason));
  const attempts = ok(await db.from("attempts").select("status, score").eq("test_id", test.id));
  const good = attempts.filter((a) => a.status === "submitted" && a.score === 15).length;
  failed = COUNT - good + errors.length + (attempts.length - COUNT);
  console.log(`${good} of ${COUNT} finished with the right score in ${seconds}s. Attempts stored: ${attempts.length}. Errors: ${errors.length}`);
  for (const e of new Set(errors)) console.log("  " + e);
  for (const [name, t] of Object.entries(timings)) {
    t.sort((a, b) => a - b);
    console.log(`  ${name.padEnd(15)} middle ${Math.round(t[t.length >> 1])} ms, slowest ${Math.round(t.at(-1)!)} ms`);
  }
} finally {
  await cleanUp();
}
process.exit(failed ? 1 : 0);
