"use client";
import { useState, useTransition } from "react";
import { changeAnswer, deleteTest, type Reply, saveAccess, setStatus } from "@/app/admin/actions";
import { ActionButton } from "@/components/admin/action-button";
import type { Option } from "@/lib/types";

export type Access = { section: string; is_open: boolean; answers_released: boolean; attempts_allowed: number };

export function StatusControls({ testId, status, attempts }: { testId: string; status: string; attempts: number }) {
  return (
    <div className="mt-3 flex flex-wrap gap-3">
      {status === "draft" ? (
        <ActionButton className="btn btn-main" action={setStatus.bind(null, testId, "published")}>
          Publish
        </ActionButton>
      ) : (
        <ActionButton action={setStatus.bind(null, testId, "draft")} confirm="Move this test back to draft? Students will not be able to start it.">
          Move to draft
        </ActionButton>
      )}
      {attempts === 0 && (
        <ActionButton action={deleteTest.bind(null, testId)} confirm="Delete this test and its questions? This cannot be undone.">
          Delete test
        </ActionButton>
      )}
    </div>
  );
}

export function AccessRow({ testId, access }: { testId: string; access: Access }) {
  const [reply, setReply] = useState<Reply>({});
  const [pending, start] = useTransition();
  const save = (change: Partial<Access>) => {
    const { is_open, answers_released, attempts_allowed } = { ...access, ...change };
    start(async () => setReply(await saveAccess(testId, access.section, { is_open, answers_released, attempts_allowed })));
  };
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line py-2">
      <strong className="w-12">8-{access.section}</strong>
      <button type="button" className={`btn ${access.is_open ? "btn-main" : ""}`} aria-pressed={access.is_open} disabled={pending} onClick={() => save({ is_open: !access.is_open })}>
        {access.is_open ? "Open (choose to close)" : "Closed (choose to open)"}
      </button>
      <label className="flex items-center gap-2">
        Attempts allowed
        <input
          key={access.attempts_allowed}
          type="number"
          min={1}
          max={20}
          defaultValue={access.attempts_allowed}
          disabled={pending}
          className="field w-20"
          onBlur={(e) => {
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= 1 && n <= 20 && n !== access.attempts_allowed) save({ attempts_allowed: n });
          }}
        />
      </label>
      <button
        type="button"
        className={`btn ${access.answers_released ? "btn-main" : ""}`}
        aria-pressed={access.answers_released}
        disabled={pending}
        onClick={() => {
          if (
            access.answers_released ||
            window.confirm(`Release answers to 8-${access.section}? They will see correct answers, and nobody in this section can start this test again.`)
          )
            save({ answers_released: !access.answers_released });
        }}
      >
        {access.answers_released ? "Answers released (choose to hide)" : "Release answers"}
      </button>
      <span role="status">{reply.error ?? reply.ok}</span>
    </li>
  );
}

type Question = {
  id: string;
  position: number;
  prompt: string;
  code: string | null;
  options: Option[];
  correct_option_id: string;
  explanation: string;
};

function ChangeAnswer({ question }: { question: Question }) {
  const [choice, setChoice] = useState(question.correct_option_id);
  const letter = "ABCD"[question.options.findIndex((o) => o.id === choice)];
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2">
        Correct answer
        <select value={choice} onChange={(e) => setChoice(e.target.value)} className="field">
          {question.options.map((o, i) => (
            <option key={o.id} value={o.id}>
              {"ABCD"[i]}
            </option>
          ))}
        </select>
      </label>
      {choice !== question.correct_option_id && (
        <ActionButton
          action={changeAnswer.bind(null, question.id, choice)}
          confirm={`Change the correct answer of question ${question.position} to ${letter}? All marks for this test will be worked out again.`}
        >
          Change and re-mark
        </ActionButton>
      )}
    </div>
  );
}

export function QuestionPreview({ questions }: { questions: Question[] }) {
  const [reveal, setReveal] = useState(false);
  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Questions as students see them</h2>
        <button type="button" className="btn" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
          {reveal ? "Hide answers" : "Show answers"}
        </button>
      </div>
      <p className="text-soft">In a real test, the order is mixed for each student.</p>
      <ol className="mt-3 space-y-5">
        {questions.map((q) => (
          <li key={q.id} className="rounded-md border-2 border-line p-4">
            <p className="font-semibold text-omr">Question {q.position}</p>
            <p className="mt-1 whitespace-pre-line text-lg font-medium">{q.prompt}</p>
            {q.code && <pre className="code mt-2">{q.code}</pre>}
            <ul className="mt-3 space-y-2">
              {q.options.map((o, i) => {
                const on = reveal && o.id === q.correct_option_id;
                return (
                  <li key={o.id} className="flex items-center gap-4">
                    <span className={`bubble ${on ? "bubble-on" : ""}`}>{"ABCD"[i]}</span>
                    <span className="min-w-0 break-words">
                      {o.text}
                      {on && <strong> (correct answer)</strong>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {reveal && (
              <>
                {q.explanation && <p className="mt-3 border-l-4 border-line pl-3">{q.explanation}</p>}
                <ChangeAnswer key={q.correct_option_id} question={q} />
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
