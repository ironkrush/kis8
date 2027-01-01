import { clockTime } from "@/lib/homework";

type Open = { section: string; is_open: boolean; mode: string; closes_at: string | null };

/** "8-A (class test until 10:45 am), 8-B (home practice)" */
export function openFor(access: Open[]): string {
  const how = (a: Open) => (a.mode === "practice" ? "home practice" : a.closes_at ? `class test until ${clockTime(a.closes_at)}` : "class test");
  const open = access.filter((a) => a.is_open);
  if (open.length === 0) return "nobody";
  if (open.length === 3 && new Set(open.map(how)).size === 1) return `all sections (${how(open[0])})`;
  return open.map((a) => `8-${a.section} (${how(a)})`).join(", ");
}
