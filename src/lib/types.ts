export type Option = { id: string; text: string };

export type AttemptView = {
  id: string;
  status: "in_progress" | "submitted" | "auto_submitted";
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
  attempts_left: number;
  attempts: { id: string; status: AttemptView["status"]; score: number | null; total: number | null }[];
};
export type HomeChapter = { number: number; title: string; tests: HomeTest[] };
