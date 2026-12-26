import type { AttemptResult } from "@/lib/types";

/** Every question with the chosen and correct option. Plain text only, because options can be HTML tags. */
export function AnswerReview({ questions }: { questions: NonNullable<AttemptResult["questions"]> }) {
  return (
    <ol className="mt-4 space-y-6">
      {questions.map((q, n) => {
        const verdict = !q.selected ? "Not answered" : q.selected === q.correct ? "Correct" : "Wrong";
        return (
          <li key={q.id} className="rounded-md border-2 border-line p-4">
            <p className="flex justify-between gap-3 text-omr">
              <span className="font-semibold">Question {n + 1}</span>
              <span className="font-semibold text-ink">{verdict}</span>
            </p>
            <p className="mt-1 whitespace-pre-line font-medium">{q.prompt}</p>
            {q.code && <pre className="code mt-2">{q.code}</pre>}
            <ul className="mt-3 space-y-2">
              {q.options.map((o, i) => (
                <li key={o.id} className="flex items-center gap-3">
                  <span className={`bubble ${o.id === q.selected ? "bubble-on" : ""}`}>{"ABCD"[i]}</span>
                  <span className="min-w-0 break-words">
                    {o.text}
                    {o.id === q.correct && <strong> (correct answer)</strong>}
                    {o.id === q.selected && o.id !== q.correct && <span> (chosen)</span>}
                  </span>
                </li>
              ))}
            </ul>
            {q.explanation && <p className="mt-3 border-l-4 border-line pl-3">{q.explanation}</p>}
          </li>
        );
      })}
    </ol>
  );
}
