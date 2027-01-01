export type Option = { id: string; text: string };

export type AttemptView = {
  id: string;
  status: "in_progress" | "submitted" | "auto_submitted";
  /** False for home practice: no marks and no warnings. */
  counts: boolean;
  title: string;
  chapter_number: number;
  chapter_title: string;
  remaining_ms: number;
  questions: {
    id: string;
    type: string;
    prompt: string;
    code: string | null;
    selected: string | null;
    options: Option[];
  }[];
};

export type AttemptResult = {
  id: string;
  status: AttemptView["status"];
  score: number | null;
  total: number | null;
  attempt_no: number;
  started_at: string;
  submitted_at: string | null;
  title: string;
  chapter_number: number;
  chapter_title: string;
  end_reason: "left_test" | null;
  counts: boolean;
  /** Fewer than half of the questions answered. Left out of every average. */
  unfinished: boolean;
  answered: number | null;
  released: boolean;
  questions:
    | {
        id: string;
        prompt: string;
        code: string | null;
        explanation: string;
        selected: string | null;
        correct: string;
        options: Option[];
      }[]
    | null;
};

export type HomeTest = {
  id: string;
  number: number;
  title: string;
  level: string;
  duration_minutes: number;
  question_count: number;
  is_open: boolean;
  mode: "class" | "practice";
  closes_at: string | null;
  attempts_left: number;
  /** Class attempts that are left, also while the test is open as home practice. */
  class_left: number;
  attempts: {
    id: string;
    status: AttemptView["status"];
    score: number | null;
    total: number | null;
    counts: boolean;
    unfinished: boolean;
  }[];
};
export type HomeLesson = {
  id: string;
  title: string;
  chapter_number: number;
  chapter_title: string;
  seen: number;
  total: number;
  label: string | null;
  done: boolean;
  opened_at: string | null;
};
export type StudentLessons = { locked: boolean; lessons: HomeLesson[] };

export type LessonProgress = { seen: number; total: number; label: string | null; done: boolean; opened_at: string };
export type AdminLessons = {
  lessons: { id: string; title: string; chapter_number: number; chapter_title: string; visible: Record<string, boolean> }[];
  students: { id: string; name: string; roll_no: number; progress: Record<string, LessonProgress> }[];
};

export type HomeChapter = { number: number; title: string; tests: HomeTest[] };

export type Mistakes = {
  locked: boolean;
  left: number;
  questions: { id: string; prompt: string; code: string | null; place: string; options: Option[] }[];
};
export type PractiseReply =
  | { result: "ok"; right: boolean; correct: string; explanation: string }
  | { result: "gone" | "locked" | "invalid" };
