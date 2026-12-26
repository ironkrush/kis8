import { Check, CircleMinus, Lightbulb, X } from "lucide-react";
import type { AttemptResult } from "@/lib/types";

const VERDICTS = {
  Correct: [Check, "bg-leaf-wash text-leaf"],
  Wrong: [X, "bg-coral-wash text-coral"],
  "Not answered": [CircleMinus, "bg-wash text-soft"],
} as const;

/** Every question with the chosen and correct option. Plain text only, because options can be HTML tags. */
export function AnswerReview({ questions }: { questions: NonNullable<AttemptResult["questions"]> }) {
  return (
    <ol className="mt-4 space-y-5">
      {questions.map((q, n) => {
        const verdict = !q.selected ? "Not answered" : q.selected === q.correct ? "Correct" : "Wrong";
        const [Icon, look] = VERDICTS[verdict];
        return (
          <li key={q.id} className="card p-4 sm:p-6">
            <p className="flex items-center justify-between gap-3">
              <span className="font-bold text-brand">Question {n + 1}</span>
              <span className={`chip ${look}`}>
                <Icon aria-hidden className="size-4" /> {verdict}
              </span>
            </p>
            <p className="mt-2 text-lg font-bold whitespace-pre-line">{q.prompt}</p>
            {q.code && <pre className="code mt-3">{q.code}</pre>}
            <ul className="mt-4 space-y-2">
              {q.options.map((o, i) => {
                const right = o.id === q.correct;
                const chosen = o.id === q.selected;
                return (
                  <li
                    key={o.id}
                    className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 ${right ? "border-leaf bg-leaf-wash" : chosen ? "border-coral bg-coral-wash" : "border-line"}`}
                  >
                    <span className={`bubble ${right ? "border-leaf bg-leaf text-white" : chosen ? "border-coral bg-coral text-white" : ""}`}>
                      {"ABCD"[i]}
                    </span>
                    <span className="min-w-0 break-words">
                      {o.text}
                      {right && <strong> (correct answer)</strong>}
                      {chosen && !right && <span> (chosen)</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {q.explanation && (
              <p className="mt-4 flex gap-2 rounded-xl bg-amber-wash px-4 py-3">
                <Lightbulb aria-hidden className="mt-0.5 size-5 shrink-0 text-amber" /> {q.explanation}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
