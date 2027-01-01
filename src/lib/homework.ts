export type StudentHomework = {
  id: string;
  lesson_id: string | null;
  test_id: string | null;
  title: string;
  chapter_number: number;
  due_at: string;
  done_at: string | null;
  started: boolean;
};
export type AdminHomework = {
  id: string;
  section: string;
  kind: "lesson" | "test";
  title: string;
  chapter_number: number;
  due_at: string;
  students: { id: string; name: string; roll_no: number; done_at: string | null; started: boolean }[];
};

export type HomeworkState = "done" | "late" | "overdue" | "started" | "waiting";

/** `late` is done after the due time; `overdue` is still not done. */
export function homeworkState(h: { due_at: string; done_at: string | null; started: boolean }, now: number): HomeworkState {
  if (h.done_at) return Date.parse(h.done_at) <= Date.parse(h.due_at) ? "done" : "late";
  if (Date.parse(h.due_at) <= now) return "overdue";
  return h.started ? "started" : "waiting";
}

const IST = { timeZone: "Asia/Kolkata" } as const;
const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", IST);
export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { ...IST, hour: "numeric", minute: "2-digit" });

/** "today, 8:00 pm", "tomorrow, 8:00 pm" or "Mon, 4 Jan, 8:00 pm". */
export function dueText(iso: string, now: number): string {
  const due = Date.parse(iso);
  const which = [-1, 0, 1].find((n) => day(now + n * 86_400_000) === day(due));
  const date =
    which === undefined
      ? new Date(due).toLocaleDateString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short" })
      : ["yesterday", "today", "tomorrow"][which + 1];
  return `${date}, ${clockTime(iso)}`;
}

/** What a date and time box gives ("2027-01-04T20:00") is Indian time, whatever the server's own clock says. */
export const fromBox = (value: string) => new Date(`${value}:00+05:30`);
/** Tomorrow at 8 in the evening, in the form a date and time box wants. */
export const tomorrowEvening = (now: number) => `${day(now + 86_400_000)}T20:00`;
