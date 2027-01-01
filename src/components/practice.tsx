"use client";
import { ArrowRight, Check, Lightbulb, RotateCcw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { practise } from "@/app/actions";
import type { Mistakes, PractiseReply } from "@/lib/types";

type Checked = Extract<PractiseReply, { result: "ok" }> & { chosen: string };

/** One question at a time. The answer comes from the server only after the student has chosen. */
export function Practice({ questions, left }: { questions: Mistakes["questions"]; left: number }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [right, setRight] = useState(0);
  const [failed, setFailed] = useState("");
  const [pending, start] = useTransition();

  if (index >= questions.length)
    return (
      <section className="card mt-5 p-7 text-center" aria-live="polite">
        <p className="text-2xl font-extrabold">
          You got {right} of {questions.length} right
        </p>
        <p className="mt-2 text-soft">
          {left - right > 0 ? `${left - right} ${left - right === 1 ? "question is" : "questions are"} left to get right.` : "All your mistakes are put right. Well done!"}
        </p>
        <button type="button" className="btn btn-main mt-5" disabled={pending} onClick={() => start(() => router.refresh())}>
          <RotateCcw aria-hidden className="size-4" /> {left - right > 0 ? "Practise the next ones" : "Check again"}
        </button>
      </section>
    );

  const q = questions[index];
  const next = () => {
    setChecked(null);
    setFailed("");
    setIndex(index + 1);
  };
  const choose = (option: string) =>
    start(async () => {
      setFailed("");
      try {
        const reply = await practise(q.id, option);
        if (reply.result === "ok") {
          setChecked({ ...reply, chosen: option });
          if (reply.right) setRight((n) => n + 1);
        } else if (reply.result === "gone") next();
        else router.refresh();
      } catch {
        setFailed("That was not sent. Check the internet and choose again.");
      }
    });

  return (
    <section className="card mt-5 p-4 sm:p-7" aria-label={`Question ${index + 1} of ${questions.length}`}>
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <strong className="text-brand">
          Question {index + 1} of {questions.length}
        </strong>
        <span className="text-soft">From {q.place}</span>
      </p>
      <h2 id="prompt" className="mt-3 text-xl leading-snug font-extrabold whitespace-pre-line">
        {q.prompt}
      </h2>
      {q.code && <pre className="code mt-4">{q.code}</pre>}
      <ul aria-labelledby="prompt" className="mt-5 space-y-3">
        {q.options.map((o, i) => {
          const correct = checked?.correct === o.id;
          const wrong = checked && !correct && checked.chosen === o.id;
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={pending || checked !== null}
                onClick={() => choose(o.id)}
                className={`flex min-h-14 w-full items-center gap-4 rounded-2xl border-2 px-3 py-2.5 text-left disabled:cursor-default disabled:opacity-100 ${correct ? "border-leaf bg-leaf-wash" : wrong ? "border-coral bg-coral-wash" : "border-line enabled:hover:border-violet enabled:hover:bg-page"}`}
              >
                <span className={`bubble ${correct ? "border-leaf bg-leaf text-white" : wrong ? "border-coral bg-coral text-white" : ""}`}>{"ABCD"[i]}</span>
                <span className="min-w-0 whitespace-pre-wrap break-words">
                  {o.text}
                  {correct && <strong> (correct answer)</strong>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {failed && <p className="alert mt-4">{failed}</p>}
      <div aria-live="polite">
        {checked && (
          <div className="mt-5">
            <p className={`flex items-center gap-2 text-lg font-extrabold ${checked.right ? "text-leaf" : "text-coral"}`}>
              {checked.right ? <Check aria-hidden className="size-6" /> : <X aria-hidden className="size-6" />}
              {checked.right ? "Right! This mistake is put right." : "Not yet. Read why, and it comes back later."}
            </p>
            {checked.explanation && (
              <p className="mt-3 flex gap-2 rounded-xl bg-amber-wash px-4 py-3">
                <Lightbulb aria-hidden className="mt-0.5 size-5 shrink-0 text-amber" /> {checked.explanation}
              </p>
            )}
            <button type="button" autoFocus className="btn btn-main mt-5" onClick={next}>
              {index + 1 < questions.length ? "Next question" : "See how you did"} <ArrowRight aria-hidden className="size-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
