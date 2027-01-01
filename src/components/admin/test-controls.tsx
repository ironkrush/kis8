"use client";
import { Clock3, DoorClosed, DoorOpen, Eye, EyeOff, Lightbulb, LightbulbOff, Lock, LockOpen, Rocket, Trash2, Undo2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { changeAnswer, deleteTest, openForAll, openTest, type Reply, saveAccess, setStatus, showAnswers } from "@/app/admin/actions";
import { ActionButton, ReplyNote } from "@/components/admin/action-button";
import { clockTime } from "@/lib/homework";
import type { Option } from "@/lib/types";

export type Access = { section: string; is_open: boolean; attempts_allowed: number; answers_released: boolean; mode: "class" | "practice"; closes_at: string | null };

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

/** Opens a test for every section, or locks it for every section. `released` are the sections that can see its answers. */
export function OpenForAll({ testId, title, open, released }: { testId: string; title: string; open: string[]; released: string[] }) {
  const all = open.length === 3;
  const shown = released.map((s) => `8-${s}`).join(", ");
  return (
    <span className="flex flex-wrap gap-2">
      {!all && (
        <ActionButton
          key="open"
          className="btn btn-main"
          action={openForAll.bind(null, testId, true)}
          confirm={shown ? `${shown} can see the answers of ${title} now. Opening the test hides them again. Open it for all sections?` : undefined}
        >
          <LockOpen aria-hidden className="size-4" /> <span className="sr-only">{title}: </span>Open for all
        </ActionButton>
      )}
      {open.length > 0 && (
        <ActionButton key="lock" action={openForAll.bind(null, testId, false)}>
          <Lock aria-hidden className="size-4" /> <span className="sr-only">{title}: </span>Lock for all
        </ActionButton>
      )}
      <OpenWithOptions testId={testId} title={title} />
    </span>
  );
}

const TIMES: [string, number | null][] = [["Until I lock it", null], ["30 minutes", 30], ["40 minutes", 40], ["60 minutes", 60], ["90 minutes", 90]];

/** A class test for a fixed time, home practice, or only some sections. */
function OpenWithOptions({ testId, title }: { testId: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"class" | "practice">("class");
  const [reply, setReply] = useState<Reply>({});
  const [pending, start] = useTransition();
  const submit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const minutes = Number(form.get("minutes")) || null;
    start(async () => {
      const answer = await openTest(testId, { sections: form.getAll("section") as ("A" | "B" | "C")[], mode, minutes });
      setReply(answer);
      if (answer.ok) dialog.current?.close();
    });
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => dialog.current?.showModal()}>
        <Clock3 aria-hidden className="size-4" /> <span className="sr-only">{title}: </span>Options
      </button>
      {reply.ok && <ReplyNote reply={reply} />}
      <dialog ref={dialog} aria-label={`Open ${title}`} className="modal">
        <form onSubmit={submit}>
          <h3 className="text-xl font-extrabold">Open {title}</h3>
          <fieldset className="mt-4 flex gap-5">
            <legend className="mb-1 font-bold">For</legend>
            {["A", "B", "C"].map((s) => (
              <label key={s} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" name="section" value={s} defaultChecked className="size-5 accent-violet" /> 8-{s}
              </label>
            ))}
          </fieldset>
          <fieldset className="mt-3 space-y-2">
            <legend className="mb-1 font-bold">As</legend>
            {(
              [
                ["class", "Class test", "Counts for marks. Full screen and warnings."],
                ["practice", "Home practice", "Never counts for marks. Students can try again, and see the correct answers each time."],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className={`flex gap-3 rounded-xl border-2 p-3 ${mode === value ? "border-violet bg-violet-wash" : "border-line"}`}>
                <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1 size-5 shrink-0 accent-violet" />
                <span>
                  <strong className="block">{label}</strong>
                  <span className="text-sm text-soft">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {mode === "class" ? (
            <label className="mt-4 flex items-center gap-3">
              <span className="font-bold">Students can start for</span>
              <select name="minutes" className="field">
                {TIMES.map(([label, value]) => (
                  <option key={label} value={value ?? ""}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="mt-4 rounded-xl bg-amber-wash px-4 py-3 text-sm">
              Students see the answers, and can tell other sections. Choose tests that no section still has to take for marks.
            </p>
          )}
          {reply.error && <p className="alert mt-4">{reply.error}</p>}
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn btn-main" disabled={pending}>
              Open now
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function AccessRow({ testId, access }: { testId: string; access: Access }) {
  const [reply, setReply] = useState<Reply>({});
  const [pending, start] = useTransition();
  const save = (change: Parameters<typeof saveAccess>[2]) => start(async () => setReply(await saveAccess(testId, access.section, change)));
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-5 py-3">
      <strong className="w-12 text-lg">8-{access.section}</strong>
      <button type="button" className={`btn ${access.is_open ? "btn-main" : ""}`} aria-pressed={access.is_open} disabled={pending} onClick={() => save({ is_open: !access.is_open })}>
        {access.is_open ? <DoorOpen aria-hidden className="size-4" /> : <DoorClosed aria-hidden className="size-4" />}
        {access.is_open ? "Open (choose to close)" : "Closed (choose to open)"}
      </button>
      {access.is_open && (access.mode === "practice" || access.closes_at) && (
        <span className="text-sm font-bold text-leaf">{access.mode === "practice" ? "Home practice" : `Until ${clockTime(access.closes_at!)}`}</span>
      )}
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
      <ReplyNote reply={reply} />
      <span className="sm:ml-auto">
        {access.answers_released ? (
          <ActionButton key="hide" action={showAnswers.bind(null, testId, access.section, false)}>
            <LightbulbOff aria-hidden className="size-4" /> Hide answers from 8-{access.section}
          </ActionButton>
        ) : (
          <ActionButton
            key="show"
            action={showAnswers.bind(null, testId, access.section, true)}
            confirm={`Let 8-${access.section} see the correct answers? This also closes the test for them. If another section still has to take this test, wait until they have finished too.`}
          >
            <Lightbulb aria-hidden className="size-4" /> Let 8-{access.section} see the answers
          </ActionButton>
        )}
      </span>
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
      <p className="text-soft">In a real test, the order depends on the roll number, so students sitting near each other never have the same question under the same number. The options are mixed too.</p>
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
