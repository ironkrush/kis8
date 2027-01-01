import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { codeAt, stepAt } from "../../src/lib/totp";

process.loadEnvFile(".env.local");
if (process.env.KIS8_ENV !== "test") throw new Error("Browser tests must never run on the live database.");

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});
const email = `e2e-${randomBytes(4).toString("hex")}@example.invalid`;
const password = randomBytes(18).toString("base64url");
const CHAPTER = 98;
const ROLLS = [901, 902, 903];
const pins: Record<string, string> = {};
let adminId = "";
let testId = "";
let admin: Page;
let asha: Page;
let attemptUrl = "";
mkdirSync("test-results/shots", { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });

const options = ["<table>", "<tr>", "<td>", "<li>"];
const file = {
  chapter: { number: CHAPTER, title: "Browser test chapter" },
  tests: [
    {
      number: 1, title: "Browser test", level: "easy", duration_minutes: 15,
      questions: [
        { type: "true_false", prompt: "TF question", code: null, options: ["True", "False"], answer: "A", explanation: "ZZSECRET", source_page: null },
        ...[1, 2, 3].map((n) => ({ type: "mcq", prompt: `Which tag starts a table? (${n})`, code: "<table>\n  <tr></tr>\n</table>", options, answer: "A", explanation: "ZZSECRET", source_page: null })),
      ],
    },
  ],
};

const LESSON = {
  slug: "ch98-browser-test",
  title: "Browser test lesson",
  html: `<!doctype html><html><head><title>L</title></head><body>${[1, 2, 3].map((n) => `<section style="height:120vh"><h2>Part ${n}</h2></section>`).join("")}</body></html>`,
};

async function cleanUp() {
  const { data: chapter } = await db.from("chapters").select("id").eq("number", CHAPTER).maybeSingle();
  const { data: tests } = await db.from("tests").select("id").eq("chapter_id", chapter?.id ?? "00000000-0000-0000-0000-000000000000");
  for (const t of tests ?? []) {
    await db.from("attempts").delete().eq("test_id", t.id);
    await db.from("tests").delete().eq("id", t.id);
  }
  await db.from("teacher_tries").delete().neq("device", "");
  await db.from("lessons").delete().eq("slug", LESSON.slug);
  await db.from("chapters").delete().eq("number", CHAPTER);
  await db.from("students").delete().in("roll_no", [...ROLLS, 904, 905]);
}
async function login(browser: Browser, roll: number, pin: string, viewport = { width: 1366, height: 768 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  await page.goto("/");
  await page.getByText("8-B", { exact: true }).click();
  await page.getByLabel("Roll number").fill(String(roll));
  await page.getByLabel("PIN").fill(pin);
  await page.getByRole("button", { name: "Start" }).click();
  return page;
}
const confirm = (page: Page) => page.getByRole("button", { name: "Yes, continue" }).click();
const pinOf = (page: Page, name: string) => page.locator("li").filter({ hasText: name }).getByTestId("pin");
const chooseOption = (page: Page, text: string) => page.getByRole("radio").filter({ hasText: text }).click();

const enter = (page: Page) => page.getByRole("button", { name: "Go to the questions" }).click();
/** Pretends that the student went to another tab: a test browser cannot really hide a page. */
const goAway = (page: Page, away: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, away);

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ browser }) => {
  await cleanUp();
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
  admin = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
});
test.afterAll(async () => {
  await cleanUp();
  if (adminId) await db.auth.admin.deleteUser(adminId);
});

test("only a listed admin can enter the teacher pages", async ({ request }) => {
  await admin.goto("/admin/students");
  await expect(admin).toHaveURL(/\/admin\/login/);
  for (const path of ["dashboard", "marks", "backup"]) expect((await request.get(`/api/admin/${path}`)).status()).toBe(401);
  expect((await request.get("/api/cron/daily")).status()).toBe(401);
  await admin.getByLabel("Password").fill(password);
  await admin.getByRole("button", { name: "Log in" }).click();
  await expect(admin.getByText("That password is not correct.")).toBeVisible();
  await db.from("admins").insert({ user_id: adminId });
  await admin.getByLabel("Password").fill(password);
  await admin.getByRole("button", { name: "Log in" }).click();
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("a class list is checked, imported, and shows PINs to the teacher", async () => {
  await admin.goto("/admin/students?section=B");
  await admin.getByText("Import a class list", { exact: true }).click();
  const upload = (rows: string) =>
    admin.getByLabel("Student list, CSV file").setInputFiles({ name: "c.csv", mimeType: "text/csv", buffer: Buffer.from(`section,roll_no,name\n${rows}`) });
  await upload("B,901,Asha Test\nZ,902,Bad");
  await expect(admin.getByText("Row 3: Section must be A, B or C")).toBeVisible();
  await upload(ROLLS.map((r, i) => `B,${r},${["Asha Test", "Bhavin Test", "=Charu Test"][i]}`).join("\n"));
  await admin.getByRole("button", { name: "Add 3 students" }).click();
  await expect(admin.getByText("3 students added")).toBeVisible();
  for (const [i, roll] of ROLLS.entries())
    pins[roll] = await pinOf(admin, ["Asha Test", "Bhavin Test", "=Charu Test"][i]).innerText();
  expect(Object.values(pins).every((p) => /^\d{4}$/.test(p))).toBe(true);
  await admin.getByRole("button", { name: "Hide PINs" }).click();
  await expect(pinOf(admin, "Asha Test")).toHaveText("••••");
  await admin.getByRole("button", { name: "Show PINs" }).click();
  await admin.getByRole("button", { name: "Print PIN slips" }).click();
  await expect(admin.locator("li").filter({ hasText: "roll number 901" })).toContainText(pins[901]);
  await shot(admin, "slips");
  await admin.getByRole("button", { name: "Back to students" }).click();
  // The database itself holds no readable PIN.
  const { data } = await db.from("student_pins").select("pin_cipher");
  expect(data!.length).toBeGreaterThanOrEqual(3);
  for (const r of data!) expect(r.pin_cipher).toMatch(/^v1\.[\w-]{43}$/); // 12 + 16 + 4 sealed bytes
});

test("questions are imported as a draft, published and opened", async ({ browser }) => {
  await admin.goto("/admin/tests/import");
  const upload = (body: object) =>
    admin.getByLabel("Question file, JSON").setInputFiles({ name: "q.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) });
  const broken = structuredClone(file);
  broken.tests[0].questions[1].options = ["<table>"];
  await upload(broken);
  await expect(admin.getByText("Test 1 in the file, question 2, options: Needs exactly 4 options")).toBeVisible();
  await upload(file);
  await admin.getByRole("button", { name: "Import as drafts" }).click();
  await expect(admin.getByText("1 test imported as drafts.")).toBeVisible();
  testId = (await db.from("tests").select("id, chapters!inner(number)").eq("chapters.number", CHAPTER).single()).data!.id;

  const student = await login(browser, 902, pins[902]);
  await expect(student).toHaveURL(/\/home/);
  await expect(student.getByText("Browser test chapter")).toHaveCount(0);

  await admin.goto(`/admin/tests/${testId}`);
  await admin.getByRole("button", { name: "Publish" }).click();
  await expect(admin.getByRole("button", { name: "Move to draft" })).toBeVisible();

  // Published but closed: the server refuses even when the start page is opened directly.
  await student.goto(`/test/${testId}`);
  await student.getByRole("button", { name: "Start the test" }).click();
  await expect(student.getByText("This test is not open for your section")).toBeVisible();
  await student.context().close();

  const row = admin.locator("li").filter({ hasText: "8-B" });
  await row.getByRole("button", { name: /^Closed/ }).click();
  await expect(row.getByRole("button", { name: /^Open/ })).toBeVisible();
  await admin.getByRole("button", { name: "Show answers" }).click();
  await shot(admin, "test-controls");
});

test("a lesson is saved, opens at the same place, locks during a test, and can be hidden", async ({ browser }) => {
  const { data: chapter } = await db.from("chapters").select("id").eq("number", CHAPTER).single();
  const { data: lesson, error } = await db.from("lessons").insert({ ...LESSON, chapter_id: chapter!.id, position: 1 }).select("id").single();
  if (error) throw error;
  const { data: asha } = await db.from("students").select("pin_hash").eq("section", "B").eq("roll_no", 901).single();
  const { data: dev } = await db.from("students").insert({ section: "B", roll_no: 904, name: "Dev Test", pin_hash: asha!.pin_hash }).select("id").single();
  const url = `/lesson/${lesson!.id}`;
  expect((await (await browser.newContext()).request.get(`/api/lessons/${lesson!.id}/view`)).status()).toBe(401);

  const first = await login(browser, 904, pins[901]);
  await first.getByRole("link", { name: /Browser test lesson/ }).last().click(); // the first one is "Do this next"
  await expect(first.getByText("33% opened")).toBeVisible();
  await first.frameLocator("iframe").getByRole("heading", { name: "Part 2" }).evaluate((h) => h.scrollIntoView());
  await expect(first.getByText("67% opened")).toBeVisible();
  await expect
    .poll(async () => (await db.from("lesson_progress").select("label").eq("student_id", dev!.id).single()).data?.label)
    .toBe("Part 2");
  await first.context().close();

  // Another computer: the same place.
  const second = await login(browser, 904, pins[901], { width: 390, height: 780 });
  await expect(second.getByTestId("next-step")).toContainText("You have seen most of the lesson. Try its test");
  const card = second.getByRole("link", { name: /Browser test lesson/ });
  await expect(card).toContainText("Continue: Part 2");
  await card.click();
  await expect(second.frameLocator("iframe").getByRole("heading", { name: "Part 2" })).toBeInViewport();
  await second.frameLocator("iframe").getByRole("heading", { name: "Part 3" }).evaluate((h) => h.scrollIntoView());
  await expect(second.getByText("100% opened")).toBeVisible();
  await second.getByRole("link", { name: "What next?" }).click();
  await expect(second.getByTestId("next-step")).toContainText("Now take its test");
  await expect(second.getByRole("img", { name: "2 stars, the goal is 5" })).toBeVisible();
  await second.goBack();
  await expect(second.frameLocator("iframe").getByRole("heading", { name: "Part 3" })).toBeInViewport();

  await admin.goto(`/admin/lessons?section=B&lesson=${lesson!.id}`);
  await expect(admin.getByRole("row").filter({ hasText: "Dev Test" })).toContainText("Finished");
  await expect(admin.getByRole("row").filter({ hasText: "Asha Test" })).toContainText("Not started");

  // A test starts in another tab: the open lesson closes, and no lesson opens until the test is over.
  const other = await second.context().newPage();
  await other.goto(`/test/${testId}`);
  await other.getByRole("button", { name: "Start the test" }).click();
  await expect(other.getByText("Question 1 of 4").first()).toBeVisible();
  await goAway(second, false);
  await expect(second.getByText("Lessons are locked during a test")).toBeVisible();
  expect((await second.request.get(`/api/lessons/${lesson!.id}/view`)).status()).not.toBe(200);
  await second.goto(url);
  await expect(second.locator("iframe")).toHaveCount(0);
  await other.close();
  await db.from("attempts").delete().eq("student_id", dev!.id);
  await second.goto(url);
  await expect(second.frameLocator("iframe").getByRole("heading", { name: "Part 3" })).toBeInViewport();

  await admin.getByRole("button", { name: "Browser test lesson: shown to 8-B" }).click();
  await expect(admin.getByRole("button", { name: "Browser test lesson: hidden from 8-B" })).toBeVisible();
  await goAway(second, false);
  await expect(second.getByText("This lesson is not open for your section now")).toBeVisible();
  await admin.getByRole("link", { name: "Teach: Browser test lesson" }).click();
  await expect(admin.frameLocator("iframe").getByRole("heading", { name: "Part 1" })).toBeVisible();
  await second.context().close();
  await db.from("students").delete().eq("id", dev!.id);
});

test("a student takes the test: no leaks, saves, survives refresh and lost network", async ({ browser }) => {
  await admin.goto("/admin?section=B");
  await expect(admin.getByText("Taking a test now (0)")).toBeVisible();

  asha = await login(browser, 901, pins[901], { width: 360, height: 740 });
  const bodies: string[] = [];
  asha.on("response", async (r) => bodies.push(await r.text().catch(() => "")));
  await expect(asha.getByText("Hi, Asha Test")).toBeVisible();
  await shot(asha, "home-phone");
  await asha.goto(`/test/${testId}`);
  await shot(asha, "rules-phone");
  await asha.getByRole("button", { name: "Start the test" }).dblclick();
  await expect(asha.getByText("Question 1 of 4").first()).toBeVisible();
  attemptUrl = asha.url();
  expect(await asha.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(asha.getByTestId("name-mark")).toContainText("8-B 901 Asha Test");
  await expect(asha.getByText("Log out")).toHaveCount(0);
  await expect(admin.getByText("Taking a test now (1)")).toBeVisible(); // no refresh on the dashboard

  // <table> is shown as text, not as a table.
  for (let i = 0; i < 4 && !(await asha.getByRole("radio").filter({ hasText: "<table>" }).count()); i++) await asha.keyboard.press("ArrowRight");
  await expect(asha.getByRole("radio").filter({ hasText: "<table>" })).toBeVisible();
  expect(await asha.locator("table").count()).toBe(0);
  await shot(asha, "test-phone");
  expect(await asha.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // Lost network: kept, retried, saved.
  await asha.context().setOffline(true);
  await chooseOption(asha, "<table>");
  await expect(asha.getByText("Not saved yet, retrying")).toBeVisible();
  await asha.context().setOffline(false);
  await expect(asha.getByText("Saved", { exact: true })).toBeVisible();

  await asha.getByRole("button", { name: "Mark for review" }).click();
  await expect(asha.getByRole("button", { name: /marked for review/ })).toBeVisible();

  // Refresh: same attempt, same answer, clock still running down.
  await db.from("attempts").update({ deadline_at: new Date(Date.now() + 5 * 60_000 + 4000).toISOString() }).eq("id", attemptUrl.split("/").pop());
  await asha.reload();
  await expect(asha.getByText("Go to full screen to see the questions")).toBeVisible();
  await expect(asha.getByRole("radio")).toHaveCount(0);
  await enter(asha);
  await expect(asha.getByRole("button", { name: /, answered, marked/ })).toBeVisible();
  await expect(asha.getByText(/^Warning/)).toHaveCount(0); // a reload is not leaving
  await expect(asha.getByTestId("clock")).toHaveText(/^0[45]:/);
  await expect(asha.getByRole("status").filter({ hasText: "5 minutes left" })).toBeVisible();

  // Keyboard: letters choose, arrows move.
  await asha.setViewportSize({ width: 1366, height: 768 });
  for (let i = 0; i < 4; i++) await asha.keyboard.press("ArrowLeft");
  for (let i = 0; i < 4; i++) {
    if (await asha.getByRole("radio").filter({ hasText: "<table>" }).count()) await chooseOption(asha, "<table>");
    else await asha.keyboard.press("b"); // False, which is wrong
    if (i < 3) await asha.keyboard.press("ArrowRight");
  }
  await expect(asha.getByRole("button", { name: /not answered/ })).toHaveCount(0);
  await expect(asha.getByText("Saved", { exact: true })).toBeVisible();
  await shot(asha, "test-lab");

  // Nothing sent to the browser held an answer, before or during the test.
  const all = bodies.join("\n") + (await asha.content());
  expect(all).toContain("Which tag starts a table?");
  expect(all).not.toMatch(/ZZSECRET|correct_option|is_correct|explanation"/);
});

test("another student cannot open, save or submit that attempt", async ({ browser }) => {
  const bhavin = await login(browser, 902, pins[902]);
  await expect(bhavin).toHaveURL(/\/home/);
  for (const path of [attemptUrl, `${attemptUrl}/result`]) {
    await bhavin.goto(path);
    await expect(bhavin.getByText("This page does not exist")).toBeVisible();
  }
  const api = `/api/attempts/${attemptUrl.split("/").pop()}`;
  const send = (path: string, data: object, origin = "http://localhost:3123") =>
    bhavin.request.post(path, { data, headers: { origin } }).then((r) => r.status());
  expect(await bhavin.request.get(api).then((r) => r.status())).toBe(404);
  const runner = "00000000-0000-4000-8000-0000000000a1";
  expect(await send(`${api}/submit`, { runner, answers: [], auto: false })).toBe(404);
  expect(await send(`${api}/watch`, { runner, open: true })).toBe(404);
  for (const path of ["submit", "watch"])
    expect(await send(`${api}/${path}`, { runner, open: true, answers: [], auto: false }, "https://evil.example")).toBe(403);
  await bhavin.context().close();
});

test("submitting asks first, and gives one result, without the answers", async () => {
  await asha.getByRole("button", { name: "Submit test" }).click();
  await expect(asha.getByText("You have answered every question.")).toBeVisible();
  await asha.getByRole("button", { name: "Yes, submit" }).dblclick();
  await expect(asha.getByTestId("score")).toHaveText("3 / 4");
  await expect(asha.getByText("Your teacher will show the correct answers")).toBeVisible();
  expect(await asha.content()).not.toContain("ZZSECRET");
  expect(await asha.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(admin.getByRole("link", { name: /Asha Test/ })).toBeVisible(); // live again
  await shot(admin, "dashboard");
  await asha.goBack().catch(() => {});
  await asha.goto(attemptUrl);
  await expect(asha).toHaveURL(/\/result$/);
  const { count } = await db.from("attempts").select("id", { count: "exact", head: true }).eq("test_id", testId);
  expect(count).toBe(1);
});

test("the test submits by itself when time is up", async ({ browser }) => {
  const bhavin = await login(browser, 902, pins[902]);
  await expect(bhavin).toHaveURL(/\/home/);
  await bhavin.goto(`/test/${testId}`);
  await bhavin.getByRole("button", { name: "Start the test" }).click();
  await expect(bhavin.getByText("Question 1 of 4").first()).toBeVisible();
  await bhavin.keyboard.press("a");
  await expect(bhavin.getByText("Saved", { exact: true })).toBeVisible();
  await db.from("attempts").update({ deadline_at: new Date(Date.now() + 4000).toISOString() }).eq("id", bhavin.url().split("/").pop());
  await bhavin.reload();
  await expect(bhavin.getByText("Time was up")).toBeVisible({ timeout: 20_000 });
  await bhavin.context().close();
});

test("five wrong PINs lock the login, also in parallel, and the teacher can unlock", async ({ browser }) => {
  const wrong = pins[903] === "5938" ? "5939" : "5938";
  const pages = await Promise.all(Array.from({ length: 8 }, () => login(browser, 903, wrong)));
  const texts = await Promise.all(pages.map((p) => p.locator(".alert").innerText()));
  expect(texts.filter((t) => t.includes("is not correct"))).toHaveLength(5);
  expect(texts.filter((t) => t.includes("Too many wrong tries"))).toHaveLength(3);
  await Promise.all(pages.map((p) => p.context().close()));

  const unknown = await login(browser, 999, "5938");
  await expect(unknown.getByText("Roll number or PIN is not correct.")).toBeVisible();
  await unknown.context().close();

  await admin.goto("/admin/students?section=B");
  await shot(admin, "students");
  await admin.getByRole("button", { name: "Unlock" }).click();
  await expect(admin.getByText("Locked", { exact: true })).toHaveCount(0);
  const charu = await login(browser, 903, pins[903]);
  await expect(charu).toHaveURL(/\/home/);

  // A new PIN shows at once, also on another open screen, and ends the old session.
  const second = await admin.context().newPage();
  await second.goto("/admin/students?section=B");
  await expect(pinOf(second, "Charu Test")).toHaveText(pins[903]);
  await admin.locator("li").filter({ hasText: "Charu Test" }).getByRole("button", { name: "Reset PIN" }).click();
  await confirm(admin);
  await expect(pinOf(admin, "Charu Test")).not.toHaveText(pins[903]);
  await expect(admin.getByText("New", { exact: true })).toBeVisible();
  const fresh = await pinOf(admin, "Charu Test").innerText();
  pins[903] = fresh;
  await expect(pinOf(second, "Charu Test")).toHaveText(fresh, { timeout: 20_000 });
  await second.close();
  await charu.reload();
  await expect(charu.getByText("Your section")).toBeVisible();
  await charu.context().close();
  const again = await login(browser, 903, fresh);
  await expect(again).toHaveURL(/\/home/);
  await again.context().close();
});

test("marks, analysis, re-marking, exports and backup", async () => {
  const { data: chapter } = await db.from("chapters").select("id").eq("number", CHAPTER).single();
  await admin.goto(`/admin/marks?section=B&chapter=${chapter!.id}`);
  const row = admin.getByRole("row").filter({ hasText: "Asha Test" });
  await expect(row.getByRole("cell").nth(2)).toHaveText("3");
  await expect(admin.getByRole("row").filter({ hasText: "Charu Test" }).getByLabel("Not attempted")).toBeVisible();
  await shot(admin, "marks");
  const csv = await (await admin.request.get(`/api/admin/marks?section=B&chapter=${chapter!.id}`)).text();
  expect(csv).toContain("8-B,901,Asha Test,3");
  expect(csv).toContain("8-B,903,'=Charu Test,Not attempted");

  await admin.goto(`/admin/analysis?section=B&test=${testId}`);
  await expect(admin.getByText("1 attempt", { exact: false }).first()).toBeVisible(); // Bhavin answered 1 of 4: unfinished
  await shot(admin, "analysis");

  // Change the true/false answer to False: Asha chose False, so 3 becomes 4.
  await admin.goto(`/admin/tests/${testId}`);
  await admin.getByRole("button", { name: "Show answers" }).click();
  const tf = admin.locator("li").filter({ hasText: "TF question" });
  await tf.getByLabel("Correct answer").selectOption("b");
  await tf.getByRole("button", { name: "Change and re-mark" }).click();
  await confirm(admin);
  await expect
    .poll(async () => (await db.from("attempts").select("score").eq("id", attemptUrl.split("/").pop()).single()).data?.score)
    .toBe(4);

  await asha.reload();
  await expect(asha.getByTestId("score")).toHaveText("4 / 4");

  await admin.goto(admin.url());
  const backup = (await (await admin.request.get("/api/admin/backup")).json()) as Record<string, object[]>;
  expect(backup.answers.length).toBeGreaterThanOrEqual(5);
  expect(JSON.stringify(backup)).not.toMatch(/pin_hash|pin_cipher|\$2[aby]\$/);
});

test("leaving the test: hidden, warned, stopped the third time, and allowed again", async ({ browser }) => {
  await admin.goto("/admin?section=B");
  const charu = await login(browser, 903, pins[903]);
  await expect(charu).toHaveURL(/\/home/);
  await charu.goto(`/test/${testId}`);
  await charu.getByRole("button", { name: "Start the test" }).click();
  await expect(charu.getByText("Question 1 of 4").first()).toBeVisible();
  await charu.keyboard.press("a");
  await expect(charu.getByText("Saved", { exact: true })).toBeVisible();

  // Copying, printing and the right-click menu are blocked, and text cannot be selected.
  expect(await charu.evaluate(() => ["copy", "cut", "paste", "contextmenu", "dragstart"].map((n) => document.querySelector("#prompt")!.dispatchEvent(new Event(n, { bubbles: true, cancelable: true }))))).toEqual(Array(5).fill(false));
  expect(await charu.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "p", ctrlKey: true, cancelable: true })))).toBe(false);
  expect(await charu.locator("#prompt").evaluate((e) => getComputedStyle(e).userSelect)).toBe("none");
  await charu.emulateMedia({ media: "print" });
  await expect(charu.locator("#prompt")).toBeHidden();
  await charu.emulateMedia({ media: null });

  // A moment away hides the questions but is not counted.
  await goAway(charu, true);
  await expect(charu.getByText("You have left the test")).toBeVisible();
  await expect(charu.locator("#prompt")).toHaveCount(0);
  await goAway(charu, false);
  await expect(charu.locator("#prompt")).toBeVisible();
  await expect(charu.getByText(/^Warning/)).toHaveCount(0);

  // Leaving full screen counts only after 10 seconds.
  await charu.evaluate(() => document.exitFullscreen());
  await expect(charu.getByText("You have left the test")).toBeVisible();
  await enter(charu);
  await expect(charu.locator("#prompt")).toBeVisible();
  await expect(charu.getByText(/^Warning/)).toHaveCount(0);

  await goAway(charu, true);
  await expect(admin.getByText(/Away now/)).toBeVisible();
  await expect(charu.getByText("Warning 1 of 3")).toBeVisible();
  await goAway(charu, false);
  await expect(admin.getByText("1 of 3")).toBeVisible();
  await shot(charu, "warning");
  await shot(admin, "dashboard-warning");

  // The network is down while away: it is reported afterwards.
  await charu.context().setOffline(true);
  await goAway(charu, true);
  await charu.waitForTimeout(3300);
  await goAway(charu, false);
  await charu.context().setOffline(false);
  await expect(charu.getByText("Warning 2 of 3")).toBeVisible();

  await goAway(charu, true);
  await expect(charu).toHaveURL(/\/result$/, { timeout: 15_000 });
  await goAway(charu, false);
  await expect(charu.getByText("You left the test 3 times")).toBeVisible();
  await shot(charu, "stopped");

  await expect(admin.getByText("Stopped for leaving the test 3 times (1)")).toBeVisible();
  await shot(admin, "dashboard-stopped");
  await admin.getByRole("button", { name: "Allow to continue" }).click();
  await expect(charu.getByText("Go to full screen to see the questions")).toBeVisible({ timeout: 15_000 });
  await enter(charu);
  await expect(charu.getByRole("button", { name: /, answered/ })).toHaveCount(1);
  await expect(charu.getByText(/^Warning/)).toHaveCount(0);

  // Opening the test on another computer stops the first one.
  const second = await login(browser, 903, pins[903]);
  await expect(second).toHaveURL(/\/home/);
  await second.goto(charu.url());
  await enter(second);
  await expect(second.locator("#prompt")).toBeVisible();
  await charu.keyboard.press("b");
  await expect(charu.getByText("Your test is open somewhere else")).toBeVisible();
  await second.getByRole("button", { name: "Submit test" }).click();
  await second.getByRole("button", { name: "Yes, submit" }).click();
  await expect(second.getByTestId("score")).toBeVisible();
  await charu.context().close();
  await second.context().close();
});

test("the fair play page, and showing the answers to a section", async () => {
  await admin.goto(`/admin/fair-play?section=B&test=${testId}`);
  await expect(admin.getByText("Left the test (")).toBeVisible();
  const charu = admin.locator("details").filter({ hasText: "Charu Test" });
  await charu.getByText("Show times").click();
  await expect(charu.getByText("Another tab, or minimised")).toHaveCount(4);
  await expect(charu.getByText("Opened in another tab or computer")).toBeVisible();
  await shot(admin, "fair-play");

  await asha.reload();
  expect(await asha.content()).not.toContain("ZZSECRET");
  await admin.goto(`/admin/tests/${testId}`);
  await admin.getByRole("button", { name: "Let 8-B see the answers" }).click();
  await confirm(admin);
  await expect(admin.getByRole("button", { name: "Hide answers from 8-B" })).toBeVisible();
  await expect(admin.locator("li").filter({ hasText: "8-B" }).getByRole("button", { name: /^Closed/ })).toBeVisible();
  await shot(admin, "answers-shown");
  await asha.reload();
  await expect(asha.getByText("ZZSECRET").first()).toBeVisible();
  await expect(asha.getByText("(correct answer)")).toHaveCount(4);
  await shot(asha, "result");
});

test("the activity page: colours, live changes, blocking and unblocking", async ({ browser }) => {
  const { data: asha } = await db.from("students").select("pin_hash").eq("section", "B").eq("roll_no", 901).single();
  await db.from("students").insert([904, 905].map((roll_no, i) => ({ section: "B", roll_no, name: ["Dev Test", "Esha Test"][i], pin_hash: asha!.pin_hash })));
  await admin.goto("/admin/activity");
  await admin.getByRole("group", { name: "Section" }).getByRole("button", { name: "8-B" }).click();
  const card = (name: string) => admin.getByTestId("student").filter({ hasText: name });
  await expect(card("Asha Test")).toContainText(/\d+%/);
  await expect(card("Dev Test")).toHaveAttribute("data-level", "new");
  await expect(card("Dev Test")).toContainText("No activity");
  // The teacher cleared Charu's warnings in the test before, so nothing is left. Two new ones show at once.
  await expect(card("Charu Test")).not.toContainText("cheating");
  const { data: charu } = await db.from("students").select("id").eq("section", "B").eq("roll_no", 903).single();
  await db.from("attempts").update({ leave_count: 2, end_reason: null }).eq("student_id", charu!.id);
  await expect(card("Charu Test")).toContainText("Left a test twice");
  await expect(card("Charu Test")).toContainText("Check for cheating");
  await shot(admin, "activity");

  // Dev logs in elsewhere: the page notices without a reload.
  const dev = await login(browser, 904, pins[901]);
  await expect(dev).toHaveURL(/\/home/);
  await expect(card("Dev Test")).toContainText("Online now");
  await expect(card("Dev Test")).toContainText("opened nothing");

  // Dev opens a test after the teacher chose everyone who has not started. Only Esha is blocked.
  await admin.getByRole("group", { name: "Show" }).getByRole("button", { name: /Not started/ }).click();
  await admin.getByRole("checkbox", { name: /Dev Test/ }).check();
  await admin.getByRole("checkbox", { name: /Esha Test/ }).check();
  const { data: lesson } = await db.from("lessons").select("id").eq("slug", LESSON.slug).single();
  const { data: ids } = await db.from("students").select("id").eq("section", "B").eq("roll_no", 904).single();
  await admin.route("**/api/admin/activity*", (r) => r.abort()); // the teacher's page is a moment behind
  await db.from("lesson_access").delete().eq("lesson_id", lesson!.id); // hidden from 8-B by the lesson test
  expect((await db.rpc("open_lesson", { p_student: ids!.id, p_lesson: lesson!.id })).data.result).toBe("ok");
  await admin.getByRole("button", { name: "Block 2" }).click();
  await expect(admin.getByRole("dialog")).toContainText("Dev Test");
  await admin.unroute("**/api/admin/activity*");
  await confirm(admin);
  await expect(admin.getByText("1 student blocked. 1 left out")).toBeVisible();
  await admin.getByRole("button", { name: /Everyone/ }).click();
  await expect(card("Esha Test")).toHaveAttribute("data-level", "blocked");
  await expect(card("Dev Test")).toHaveAttribute("data-level", "learning");

  const esha = await login(browser, 905, pins[901]);
  await expect(esha.getByText("Your teacher has blocked this account")).toBeVisible();
  await admin.getByRole("checkbox", { name: /Dev Test/ }).check();
  await admin.getByRole("button", { name: "Block 1" }).click();
  await confirm(admin);
  await expect(card("Dev Test")).toHaveAttribute("data-level", "blocked");
  await dev.reload();
  await expect(dev.getByRole("button", { name: "Start" })).toBeVisible(); // logged out at once
  await admin.getByRole("checkbox", { name: /Esha Test/ }).check();
  await admin.getByRole("button", { name: "Unblock 1" }).click();
  await confirm(admin);
  await expect(card("Esha Test")).toHaveAttribute("data-level", "new");
  await esha.getByLabel("PIN").fill(pins[901]);
  await esha.getByRole("button", { name: "Start" }).click();
  await expect(esha).toHaveURL(/\/home/);
  await admin.setViewportSize({ width: 390, height: 800 });
  await shot(admin, "activity-phone");
  expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await admin.setViewportSize({ width: 1366, height: 768 });
});

test("one button opens or locks a test for all sections", async () => {
  await admin.goto("/admin/tests");
  const test = admin.locator("li").filter({ hasText: "Browser test" });
  const open = async () => (await db.from("test_access").select("is_open").eq("test_id", testId)).data!.filter((a) => a.is_open).length;
  await test.getByRole("button", { name: /Open for all/ }).click();
  const dialog = admin.getByRole("dialog"); // 8-B can see the answers from the test before
  await expect(dialog).toContainText("8-B can see the answers");
  await confirm(admin);
  await expect(test.getByText("Open for: all sections")).toBeVisible();
  expect(await open()).toBe(3);
  await shot(admin, "tests");
  await test.getByRole("button", { name: /Lock for all/ }).click();
  await expect(test.getByText("Open for: nobody")).toBeVisible();
  expect(await open()).toBe(0);
});

test("an unfinished test is shown by itself, and gets a second chance", async () => {
  const { data: chapter } = await db.from("chapters").select("id").eq("number", CHAPTER).single();
  await admin.goto(`/admin/marks?section=B&chapter=${chapter!.id}`);
  await expect(admin.getByRole("row").filter({ hasText: "Bhavin Test" })).toContainText("Unfinished");
  await admin.goto("/admin/activity");
  await admin.getByRole("group", { name: "Show" }).getByRole("button", { name: /Unfinished test/ }).click();
  const card = admin.getByTestId("student").filter({ hasText: "Bhavin Test" });
  await expect(card).toContainText("1 unfinished test");
  await expect(card).toHaveAttribute("data-level", "learning"); // not red
  await shot(admin, "unfinished");
  await card.getByRole("button", { name: "Give a second chance" }).click();
  await expect(card).toContainText("Can start again");
});

test("home practice: no warnings, a reminder to slow down, answers at once, and mistakes to practise", async ({ browser }) => {
  await admin.goto("/admin/tests");
  const card = admin.locator("li").filter({ hasText: "Browser test" });
  await card.getByRole("button", { name: /Options/ }).click();
  const dialog = admin.getByRole("dialog");
  for (const s of ["8-A", "8-C"]) await dialog.getByLabel(s).uncheck();
  await dialog.getByText("Home practice").click();
  await shot(admin, "open-options");
  await dialog.getByRole("button", { name: "Open now" }).click();
  await expect(card.getByText("Open for: 8-B (home practice)")).toBeVisible();

  const bhavin = await login(browser, 902, pins[902], { width: 390, height: 780 });
  await bhavin.getByRole("link", { name: "Open Browser test" }).click();
  await expect(bhavin.getByText("This is home practice")).toBeVisible();
  await expect(bhavin.getByText("If you leave the test, you get a warning")).toHaveCount(0);
  await bhavin.getByRole("button", { name: "Start the practice" }).click();
  await expect(bhavin.getByText("Question 1 of 4").first()).toBeVisible();
  expect(await bhavin.evaluate(() => document.fullscreenElement)).toBeNull();
  await goAway(bhavin, true);
  await expect(bhavin.locator("#prompt")).toBeVisible(); // nothing is hidden and nothing is counted
  await goAway(bhavin, false);
  for (let i = 0; i < 4; i++) {
    if (await bhavin.getByRole("radio").filter({ hasText: "<table>" }).count()) await chooseOption(bhavin, i < 3 ? "<td>" : "<table>");
    else await bhavin.keyboard.press("a"); // True, which is wrong since the teacher changed it
    if (i === 0) await expect(bhavin.getByText("Slow down.")).toHaveCount(0);
    if (i === 1) {
      await expect(bhavin.getByText("Slow down.")).toBeVisible();
      await shot(bhavin, "slow-down-phone");
    }
    await bhavin.keyboard.press("ArrowRight");
  }
  await expect(bhavin.getByText("Saved", { exact: true })).toBeVisible();
  await bhavin.getByRole("button", { name: "Submit test" }).click();
  await bhavin.getByRole("button", { name: "Yes, submit" }).click();
  await expect(bhavin.getByText("This is not for marks")).toBeVisible();
  await expect(bhavin.getByText("ZZSECRET").first()).toBeVisible();

  const { data } = await db.from("attempts").select("score, total, counts").eq("test_id", testId).eq("counts", false).single();
  const wrong = data!.total - data!.score;
  expect(wrong).toBeGreaterThanOrEqual(2);
  const sent: string[] = [];
  bhavin.on("response", async (r) => sent.push(await r.text().catch(() => "")));
  await bhavin.getByRole("link", { name: `Practise your mistakes (${wrong})` }).click();
  await expect(bhavin.getByText(`Question 1 of ${wrong}`)).toBeVisible();
  expect(sent.join("\n") + (await bhavin.content())).not.toMatch(/ZZSECRET|correct_option/);
  let right = 0;
  for (let i = 1; i <= wrong; i++) {
    const options = bhavin.getByRole("listitem").getByRole("button");
    const table = options.filter({ hasText: "<table>" });
    await expect(bhavin.getByText(`Question ${i} of ${wrong}`)).toBeVisible();
    if (i > 1 && (await table.count())) { await table.click(); right++; }
    else await options.filter({ hasText: (await table.count()) ? "<li>" : "True" }).click();
    await expect(bhavin.getByText("(correct answer)")).toBeVisible();
    await expect(bhavin.getByText("ZZSECRET")).toBeVisible();
    if (i === 1) await shot(bhavin, "practice-phone");
    await bhavin.getByRole("button", { name: /Next question|See how you did/ }).click();
  }
  await expect(bhavin.getByText(`You got ${right} of ${wrong} right`)).toBeVisible();
  await bhavin.goto("/home");
  await expect(bhavin.getByText(`${wrong - right} ${wrong - right === 1 ? "question" : "questions"} to get right`).first()).toBeVisible();
  await shot(bhavin, "home-new-phone");
  expect(await bhavin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await bhavin.setViewportSize({ width: 1366, height: 768 });
  await shot(bhavin, "home-new");
  await bhavin.context().close();
  // Still unfinished in class: practice is never a mark.
  await admin.goto("/admin/activity");
  await expect(admin.getByTestId("student").filter({ hasText: "Bhavin Test" })).toContainText("1 practice test");
  await expect(admin.getByTestId("student").filter({ hasText: "Bhavin Test" })).toContainText("1 unfinished test");
});

test("homework: set for a section, seen and done by a student, followed by the teacher", async ({ browser }) => {
  await admin.goto("/admin/homework");
  await admin.getByLabel("Lesson or test").selectOption({ label: `Lesson: ${LESSON.title}` });
  for (const s of ["8-A", "8-C"]) await admin.getByLabel(s).uncheck();
  await admin.getByLabel("Due").fill("2020-01-01T10:00");
  await admin.getByRole("button", { name: "Set homework" }).click();
  await expect(admin.getByText("must be later than now")).toBeVisible();
  await admin.getByLabel("Lesson or test").selectOption({ label: `Lesson: ${LESSON.title}` });
  for (const s of ["8-A", "8-C"]) await admin.getByLabel(s).uncheck();
  await admin.getByRole("button", { name: "Set homework" }).click();
  const item = admin.getByTestId("homework");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("8-B, Chapter 98, lesson");
  await expect(item).toContainText(/Due tomorrow, 8:00/);

  const esha = await login(browser, 905, pins[901]);
  await expect(esha.getByTestId("next-step")).toContainText("Your homework");
  await esha.getByRole("link", { name: `Do homework: ${LESSON.title}` }).click();
  for (const [n, pct] of [[2, 67], [3, 100]]) {
    await esha.frameLocator("iframe").getByRole("heading", { name: `Part ${n}` }).evaluate((h) => h.scrollIntoView());
    await expect(esha.getByText(`${pct}% opened`)).toBeVisible();
  }
  await expect.poll(async () => (await db.from("lesson_progress").select("finished_at").not("finished_at", "is", null)).data?.length).toBe(1);
  await esha.goto("/home");
  await expect(esha.getByRole("region", { name: "Homework" })).toContainText("Done on time");
  await esha.locator("summary").filter({ hasText: "Badges:" }).click();
  await shot(esha, "home-homework");
  await esha.context().close();

  await admin.reload();
  const group = item.locator("details").filter({ hasText: "Done on time" });
  await group.locator("summary").click();
  await expect(group).toContainText("905. Esha Test");
  await shot(admin, "homework");
  await item.getByRole("button", { name: "Remove" }).click();
  await confirm(admin);
  await expect(admin.getByText("No homework yet.")).toBeVisible();
});

test("the report for parents: one page for each student", async () => {
  await admin.goto("/admin/marks?section=B");
  await admin.getByRole("link", { name: "Parent reports" }).click();
  const sheets = admin.getByTestId("report");
  await expect(sheets.filter({ hasText: "Asha Test" })).toContainText("100%");
  await expect(sheets.filter({ hasText: "Bhavin Test" })).toContainText("No test yet");
  await expect(sheets.filter({ hasText: "Bhavin Test" })).toContainText("One test was started but not finished.");
  await expect(admin.getByRole("button", { name: /^Print \d+ pages$/ })).toBeVisible();
  await admin.emulateMedia({ media: "print" });
  await expect(admin.getByRole("link", { name: "Back to marks" })).toBeHidden();
  const pages = (await admin.pdf({ format: "A4" })).toString("latin1").match(/\/Type\s*\/Page[^s]/g)!.length;
  expect(pages).toBe(await sheets.count());
  await admin.emulateMedia({ media: null });
  const { data: bhavin } = await db.from("students").select("id").eq("section", "B").eq("roll_no", 902).single();
  await admin.goto(`/admin/report?student=${bhavin!.id}`);
  await expect(sheets).toHaveCount(1);
  await shot(admin, "report");
});

test("the teacher connects an authenticator app, which replaces the password", async ({ browser }) => {
  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto("/admin/login");
  await elsewhere.getByLabel("Password").fill(password);
  await elsewhere.getByRole("button", { name: "Log in" }).click();
  await expect(elsewhere.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await admin.goto("/admin/account");
  const proof = async (value: string) => {
    await admin.getByLabel("Your current password").fill(value);
    await admin.getByRole("button", { name: "Connect my phone" }).click();
  };
  await proof("wrong-password");
  await expect(admin.getByText("That password is not correct.")).toBeVisible();
  await proof(password);
  await expect(admin.getByRole("img", { name: /QR code/ })).toBeVisible();
  await shot(admin, "authenticator");
  const key = (await admin.getByTestId("setup-key").textContent())!.replace(/\s/g, "");
  const bits = [...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const step = stepAt();
  const wrong = String((Number(codeAt(secret, step)) + 1) % 1_000_000).padStart(6, "0");
  await admin.getByLabel("6-digit code").fill(wrong); // sends itself after the sixth digit
  await expect(admin.getByText("That code is not correct.")).toBeVisible();
  await admin.getByLabel("6-digit code").fill(codeAt(secret, step));
  const backup = await admin.getByTestId("backup").innerText();
  expect(backup).toMatch(/^([A-Z2-7]{4}-){4}[A-Z2-7]{4}$/);
  await shot(admin, "backup-code");
  await admin.goto("/admin"); // still logged in
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await elsewhere.goto("/admin"); // every other computer is logged out
  await expect(elsewhere).toHaveURL(/login/);
  const { data: row } = await db.from("teacher_app").select("secret_cipher").eq("user_id", adminId).single();
  expect(row!.secret_cipher).not.toContain(key);

  const visit = async () => {
    const page = await (await browser.newContext()).newPage();
    await page.goto("/admin/login");
    return page;
  };
  const type = async (page: Page, code: string) => page.getByLabel("6-digit code").fill(code);
  const usePassword = async (page: Page, value: string) => {
    if (!(await page.getByLabel("Backup code").isVisible())) await page.getByText("I don't have my phone").click();
    await page.getByLabel("Backup code").fill(value);
    await page.getByRole("button", { name: "Log in with backup code" }).click();
  };

  // A code works once: the one used for connecting is refused, the next one is accepted, and then refused too.
  const next = codeAt(secret, step + 1);
  const phone = await visit();
  await shot(phone, "teacher-login");
  await type(phone, codeAt(secret, step));
  await expect(phone.getByText("it was used already")).toBeVisible();
  await type(phone, next);
  await expect(phone.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const other = await visit();
  await type(other, next);
  await expect(other.getByText("it was used already")).toBeVisible();

  // Someone else guesses until new computers are locked. The teacher's own computer and the backup code still work.
  for (let i = 0; i < 4; i++) {
    await other.reload();
    await type(other, wrong);
    await expect(other.getByText("it was used already")).toBeVisible();
  }
  await other.reload();
  await type(other, wrong);
  await expect(other.getByText("Too many wrong tries. Wait 15 minutes.")).toBeVisible();
  await phone.getByRole("button", { name: "Log out" }).click();
  await expect(phone).toHaveURL(/login/);
  await type(phone, wrong);
  await expect(phone.getByText("it was used already")).toBeVisible();
  await expect(phone.getByText("Too many")).toHaveCount(0);
  await usePassword(other, password);
  await expect(other.getByText("That backup code is not correct.")).toBeVisible();
  await usePassword(other, backup.toLowerCase());
  await expect(other.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});
