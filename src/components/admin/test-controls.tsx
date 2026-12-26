"use client";
import { DoorClosed, DoorOpen, Eye, EyeOff, Lightbulb, Rocket, Trash2, Undo2 } from "lucide-react";
import { useState, useTransition } from "react";
import { changeAnswer, deleteTest, type Reply, saveAccess, setStatus } from "@/app/admin/actions";
import { ActionButton, ReplyNote } from "@/components/admin/action-button";
import { Confirm } from "@/components/admin/confirm";
import type { Option } from "@/lib/types";

export type Access = { section: string; is_open: boolean; answers_released: boolean; attempts_allowed: number };

export function StatusControls({ testId, status, attempts }: { testId: string; status: string; attempts: number }) {
  return (
    <div className="mt-3 flex flex-wrap gap-3">
      {status === "draft" ? (
        <ActionButton className="btn btn-main" action={setStatus.bind(null, testId, "published")}>
          <Rocket aria-hidden className="size-4" /> Publish
        </ActionButton>
      ) : (
        <ActionButton action={setStatus.bind(null, testId, "draft")} confirm="Move this test back to draft? Students will not be able to start it.">
          <Undo2 aria-hidden className="size-4" /> Move to draft
        </ActionButton>
      )}
      {attempts === 0 && (
        <ActionButton action={deleteTest.bind(null, testId)} confirm="Delete this test and its questions? This cannot be undone.">
          <Trash2 aria-hidden className="size-4" /> Delete test
        </ActionButton>
      )}
    </div>
  );
}

export function AccessRow({ testId, access }: { testId: string; access: Access }) {
  const [reply, setReply] = useState<Reply>({});
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const save = (change: Partial<Access>) => {
    const { is_open, answers_released, attempts_allowed } = { ...access, ...change };
    start(async () => setReply(await saveAccess(testId, access.section, { is_open, answers_released, attempts_allowed })));
  };
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-5 py-3">
      <strong className="w-12 text-lg">8-{access.section}</strong>
      <button type="button" className={`btn ${access.is_open ? "btn-main" : ""}`} aria-pressed={access.is_open} disabled={pending} onClick={() => save({ is_open: !access.is_open })}>
        {access.is_open ? <DoorOpen aria-hidden className="size-4" /> : <DoorClosed aria-hidden className="size-4" />}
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
        onClick={() => (access.answers_released ? save({ answers_released: false }) : setAsking(true))}
      >
        <Lightbulb aria-hidden className="size-4" />
        {access.answers_released ? "Answers released (choose to hide)" : "Release answers"}
      </button>
      {asking && (
        <Confirm
          question={`Release answers to 8-${access.section}? They will see correct answers, and nobody in this section can start this test again.`}
          onYes={() => save({ answers_released: true })}
          onClose={() => setAsking(false)}
        />
      )}
      <ReplyNote reply={reply} />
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
        <h2 className="text-lg font-extrabold">Questions as students see them</h2>
        <button type="button" className="btn" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
          {reveal ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
          {reveal ? "Hide answers" : "Show answers"}
        </button>
      </div>
      <p className="text-soft">In a real test, the order is mixed for each student.</p>
      <ol className="mt-3 space-y-5">
        {questions.map((q) => (
          <li key={q.id} className="card p-5">
            <p className="font-bold text-brand">Question {q.position}</p>
            <p className="mt-1 text-lg font-bold whitespace-pre-line">{q.prompt}</p>
            {q.code && <pre className="code mt-2">{q.code}</pre>}
            <ul className="mt-3 space-y-2">
              {q.options.map((o, i) => {
                const on = reveal && o.id === q.correct_option_id;
                return (
                  <li key={o.id} className="flex items-center gap-4">
                    <span className={`bubble ${on ? "border-leaf bg-leaf text-white" : ""}`}>{"ABCD"[i]}</span>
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
                {q.explanation && <p className="mt-4 rounded-xl bg-amber-wash px-4 py-3">{q.explanation}</p>}
                <ChangeAnswer key={q.correct_option_id} question={q} />
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
