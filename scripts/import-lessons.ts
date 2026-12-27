// Puts the lesson pages into the database in .env.local. Run: npm run import:lessons
// The pages are private: they stay in the "lessons" folder, which is not in the repository.
// lessons/list.json: [{ "slug", "chapter", "position", "title", "file" }]
// Running it again updates a lesson with the same slug and keeps the students' progress.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

type Item = { slug: string; chapter: number; position: number; title: string; file: string };
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const must = <T>({ data, error }: { data: T; error: { message: string } | null }) => {
  if (error) throw new Error(error.message);
  return data;
};

const list = JSON.parse(readFileSync("lessons/list.json", "utf8")) as Item[];
const chapters = new Map((must(await db.from("chapters").select("id, number")) ?? []).map((c) => [c.number as number, c.id as string]));
const rows = list.map(({ slug, chapter, position, title, file }) => {
  const html = readFileSync(`lessons/${file}`, "utf8")
    // Fonts and the Python engine come from Kizbo, so a student's browser contacts no other website.
    .replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/g, '<link rel="stylesheet" href="/lesson-files/fonts.css">')
    .replaceAll("https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/", "/lesson-files/");
  if (/googleapis|jsdelivr|unpkg|cdnjs|<(script|img|link)[^>]+(src|href)="https?:/.test(html))
    throw new Error(`${file} still loads something from another website.`);
  if (!chapters.has(chapter)) throw new Error(`Chapter ${chapter} does not exist yet. Import its tests first.`);
  return { slug, chapter_id: chapters.get(chapter), position, title, html, updated_at: new Date().toISOString() };
});
const saved = must(await db.from("lessons").upsert(rows, { onConflict: "slug" }).select("slug, title")) ?? [];
for (const l of saved) console.log(`saved  ${l.slug}  (${l.title})`);
