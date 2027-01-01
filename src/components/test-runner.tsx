"use client";
import { ArrowLeft, ArrowRight, Clock3, CloudCheck, Flag, Hourglass, Maximize, MonitorX, Send, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type GuardState, MAX_LEAVES, useGuard } from "@/components/use-guard";
import { leaveFullScreen } from "@/lib/full-screen";
import { newPace } from "@/lib/pace";
import type { AttemptView } from "@/lib/types";

const LETTERS = "ABCD";
const RETRY_MS = 2000;
const SYNC_MS = 15_000;
type SaveState = "saved" | "saving" | "retrying" | "logged_out";
type Stored = { pending: Record<string, string>; marked: string[] };

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const toList = (pending: Record<string, string>) =>
  Object.entries(pending).map(([question_id, option_id]) => ({ question_id, option_id }));

function load(key: string): Stored {
  try {
    return { pending: {}, marked: [], ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return { pending: {}, marked: [] };
  }
}
function store(key: string, value: Stored) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows can refuse storage. Answers still go to the server.
  }
}
const post = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });

const never = () => () => {};

/** Unsent answers live in the browser, so the test is drawn only once the browser is ready. */
export function TestRunner(props: { view: AttemptView; who: string }) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return ready ? <Runner {...props} /> : <p className="p-6">Opening your test...</p>;
}

/** Shown in place of the question while the student is not properly in the test. */
function Gate({ state, onEnter }: { state: Exclude<GuardState, "ok">; onEnter: () => Promise<boolean> }) {
  const [failed, setFailed] = useState(false);
  if (state === "opening") return <p className="card p-7 text-lg font-bold">Opening your test...</p>;
  const moved = state === "moved";
  const Icon = moved ? MonitorX : Maximize;
  return (
    <section className="card p-7 text-center sm:p-12">
      <Icon aria-hidden className="mx-auto size-12 text-violet" />
      <h2 className="mt-4 text-2xl font-extrabold">
        {moved ? "Your test is open somewhere else" : state === "away" ? "You have left the test" : "Go to full screen to see the questions"}
      </h2>
      <p className="mx-auto mt-2 max-w-md">
        {moved
          ? "It was opened in another tab or on another computer, so this page has stopped. If that was not you, tell your teacher now."
          : "The timer is still running. Your answers are saved."}
      </p>
      {!moved && (
        <button type="button" className="btn btn-go mt-6" onClick={async () => setFailed(!(await onEnter()))}>
          Go to the questions
        </button>
      )}
      {failed && <p className="alert mt-4">Full screen did not open. Press the button again, or ask your teacher.</p>}
    </section>
  );
}

/** The student's name, faintly across the question, so that a photo shows whose screen it was. */
function NameMark({ who }: { who: string }) {
  return (
    <div aria-hidden data-testid="name-mark" className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
      <p className="absolute -inset-24 -rotate-12 text-lg leading-[5rem] font-bold break-words text-ink/8">
        {`${who} \u00a0 \u00a0 `.repeat(60)}
      </p>
    </div>
  );
}

function Runner({ view, who }: { view: AttemptView; who: string }) {
  const router = useRouter();
  const { questions } = view;
  const key = `kis8:${view.id}`;
  const url = `/api/attempts/${view.id}`;

  const [initial] = useState(() => load(key));
  const [answers, setAnswers] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(questions.flatMap((q) => (q.selected ? [[q.id, q.selected]] : []))),
    ...initial.pending,
  }));
  const [marked, setMarked] = useState<string[]>(initial.marked);
  const [index, setIndex] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [remaining, setRemaining] = useState(view.remaining_ms);
  const [notice, setNotice] = useState("");
  const [finishing, setFinishing] = useState(false);

  const pending = useRef(initial.pending);
  const sending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const finished = useRef(false);
  const deadline = useRef(0); // on the browser's steady clock, which ignores the date and time setting
  const dialog = useRef<HTMLDialogElement>(null);

  const showResult = useCallback(() => {
    finished.current = true;
    try {
      localStorage.removeItem(key);
      localStorage.removeItem(`kis8:left:${view.id}`);
    } catch {}
    leaveFullScreen();
    router.replace(`/attempt/${view.id}/result`);
  }, [key, router, view.id]);

  const loggedOut = useCallback(() => setSaveState("logged_out"), []);
  const { runner, live, state, leaves, setLeaves, lose, enter } = useGuard({
    attemptId: view.id,
    watch: view.counts,
    finished,
    onFinished: showResult,
    onLoggedOut: loggedOut,
  });

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (sending.current || finished.current || !live.current) return;
    const batch = { ...pending.current };
    if (Object.keys(batch).length === 0) return setSaveState("saved");
    sending.current = true;
    let again = false;
    try {
      const res = await post(`${url}/answers`, { runner, answers: toList(batch) });
      const body = (await res.json()) as { result: string; remaining_ms?: number };
      if (body.result === "saved") {
        for (const [q, o] of Object.entries(batch)) if (pending.current[q] === o) delete pending.current[q];
        store(key, { ...load(key), pending: pending.current });
        deadline.current = performance.now() + body.remaining_ms!;
        again = Object.keys(pending.current).length > 0;
        setSaveState(again ? "saving" : "saved");
      } else if (body.result === "logged_out") {
        setSaveState("logged_out");
      } else if (body.result === "finished" || body.result === "late") {
        showResult();
      } else if (body.result === "moved") {
        lose();
      } else if (body.result === "invalid") {
        pending.current = {};
        store(key, { ...load(key), pending: {} });
        setSaveState("saved");
      } else throw new Error("not saved");
    } catch {
      setSaveState("retrying");
      timer.current = setTimeout(() => flushRef.current(), RETRY_MS);
    } finally {
      sending.current = false;
    }
    if (again) void flushRef.current();
  }, [key, live, lose, runner, showResult, url]);
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const finish = useCallback(
    async (auto: boolean) => {
      if (finished.current) return;
      finished.current = true;
      setFinishing(true);
      dialog.current?.close();
      for (;;) {
        try {
          const res = await post(`${url}/submit`, { runner, answers: toList(pending.current), auto });
          if (res.status === 401) {
            finished.current = false;
            setFinishing(false);
            return setSaveState("logged_out");
          }
          if (res.ok) return showResult();
          if (res.status === 409) {
            finished.current = false;
            setFinishing(false);
            return lose();
          }
          if (res.status === 404) return router.replace("/home");
          if (res.status === 400) pending.current = {}; // damaged data in the browser must not block submitting
        } catch {}
        await new Promise((r) => setTimeout(r, RETRY_MS));
      }
    },
    [lose, router, runner, showResult, url],
  );

  // Countdown, from the time left that the server reported.
  useEffect(() => {
    deadline.current = performance.now() + view.remaining_ms;
    let last = view.remaining_ms;
    const tick = () => {
      const left = Math.max(0, deadline.current - performance.now());
      for (const m of [5, 1]) {
        if (left <= m * 60_000 && last > m * 60_000) setNotice(`${m} ${m === 1 ? "minute" : "minutes"} left`);
      }
      last = left;
      setRemaining(left);
      if (left === 0 && live.current) void finish(true);
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [finish, live, view.remaining_ms]);

  // Ask the server for the real time left and the warnings: on opening, every 15 seconds, and when
  // the computer wakes or reconnects.
  const opened = state !== "opening";
  useEffect(() => {
    if (!opened) return;
    const sync = async () => {
      if (document.visibilityState !== "visible" || finished.current) return;
      try {
        const res = await fetch(`${url}?runner=${runner}`, { cache: "no-store" });
        if (res.status === 401) return setSaveState("logged_out");
        const body = (await res.json()) as { status?: string; remaining_ms?: number; leaves?: number; moved?: boolean };
        if (body.status && body.status !== "in_progress") return showResult();
        if (body.remaining_ms !== undefined) deadline.current = performance.now() + body.remaining_ms;
        if (body.leaves !== undefined) setLeaves(body.leaves);
        if (body.moved) return lose();
        void flushRef.current();
      } catch {
        // Offline. The countdown carries on and saving retries by itself.
      }
    };
    void sync();
    const every = setInterval(sync, SYNC_MS);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
      clearInterval(every);
      clearTimeout(timer.current);
    };
  }, [lose, opened, runner, setLeaves, showResult, url]);

  const question = questions[index];
  const [pace] = useState(newPace);
  const [hurry, setHurry] = useState(false);
  useEffect(() => {
    if (state === "ok") pace.show(question.id, performance.now());
  }, [pace, question.id, state]);
  const choose = useCallback(
    (option: string) => {
      if (finished.current) return;
      setHurry(pace.answer(question.id, performance.now()));
      setAnswers((a) => ({ ...a, [question.id]: option }));
      pending.current = { ...pending.current, [question.id]: option };
      store(key, { ...load(key), pending: pending.current });
      setSaveState((s) => (s === "saved" ? "saving" : s));
      void flushRef.current();
    },
    [key, pace, question.id],
  );
  const go = useCallback(
    (to: number) => setIndex(Math.min(questions.length - 1, Math.max(0, to))),
    [questions.length],
  );
  const toggleMark = () => {
    const next = marked.includes(question.id) ? marked.filter((m) => m !== question.id) : [...marked, question.id];
    setMarked(next);
    store(key, { pending: pending.current, marked: next });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (state !== "ok" || e.ctrlKey || e.metaKey || e.altKey || dialog.current?.open) return;
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else {
        const option = e.key.length === 1 ? question.options[LETTERS.indexOf(e.key.toUpperCase())] : undefined;
        if (!option) return;
        choose(option.id);
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, go, index, question, state]);

  const unanswered = questions.filter((q) => !answers[q.id]).length;
  const answered = questions.length - unanswered;
  const low = remaining <= 60_000;

  return (
    <div className="no-print select-none">
      <header className="hero sticky top-0 z-10 shadow-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2">
        <div>
          <p className="text-sm text-white/85">
            Chapter {view.chapter_number}
            {!view.counts && ", home practice"}
          </p>
          <h1 className="text-lg leading-tight font-extrabold">{view.title}</h1>
        </div>
        <p
          className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xl font-extrabold tabular-nums ${low ? "bg-coral text-white ring-2 ring-white" : "bg-white text-ink"}`}
        >
          <Clock3 aria-hidden className="size-5" />
          <span className="sr-only">Time left </span>
          <span data-testid="clock">{clock(remaining)}</span>
        </p>
        </div>
        <div aria-hidden className="h-1.5 bg-white/20">
          <div className="h-full rounded-r-full bg-sun" style={{ width: `${(100 * answered) / questions.length}%` }} />
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-10">

      <p role="status" className={notice ? "alert mt-3" : "sr-only"}>
        {notice}
      </p>
      {saveState === "logged_out" && (
        <p className="alert mt-3">
          You have been logged out. Your answers are kept on this computer.{" "}
          {/* A full page load, so the login page starts clean. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="link">
            Log in again to carry on
          </a>
        </p>
      )}

      {leaves > 0 && (
        <p role="alert" className="alert mt-3 flex items-center gap-2 font-bold">
          <TriangleAlert aria-hidden className="size-5 shrink-0" />
          Warning {leaves} of {MAX_LEAVES}: you left the test. {leaves === MAX_LEAVES - 1 ? "Next time" : "The third time"}, it is submitted.
        </p>
      )}

      {hurry && state === "ok" && (
        <p role="status" className="mt-3 flex items-center gap-3 rounded-xl border border-sun bg-amber-wash px-4 py-3">
          <Hourglass aria-hidden className="size-6 shrink-0 text-amber" />
          <span>
            <strong>Slow down.</strong> Read the whole question and every option before you choose. You have time: {clock(remaining)} left.
          </span>
        </p>
      )}

      {state !== "ok" ? (
        <div className="mt-5">
          <Gate state={state} onEnter={enter} />
        </div>
      ) : (
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_19rem]">
        <section className="card relative p-4 sm:p-7" aria-label={`Question ${index + 1} of ${questions.length}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-brand">
              Question {index + 1} of {questions.length}
            </p>
            <p role="status" className={`flex items-center gap-1.5 text-sm font-bold ${saveState === "retrying" ? "text-coral" : "text-soft"}`}>
              {saveState === "saved" && <CloudCheck aria-hidden className="size-4 text-leaf" />}
              {saveState === "retrying" ? "Not saved yet, retrying" : saveState === "saving" ? "Saving..." : saveState === "saved" ? "Saved" : ""}
            </p>
          </div>
          <h2 id="prompt" className="mt-3 text-xl leading-snug font-extrabold whitespace-pre-line sm:text-2xl">
            {question.prompt}
          </h2>
          {question.code && <pre className="code mt-4">{question.code}</pre>}

          <div role="radiogroup" aria-labelledby="prompt" className="mt-5 space-y-3">
            {question.options.map((o, i) => {
              const on = answers[question.id] === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => choose(o.id)}
                  className={`flex min-h-14 w-full items-center gap-4 rounded-2xl border-2 px-3 py-2.5 text-left ${on ? "border-violet bg-violet-wash font-bold" : "border-line hover:border-[#b9a9dc] hover:bg-page"}`}
                >
                  <span className={`bubble ${on ? "bubble-on" : ""}`}>{LETTERS[i]}</span>
                  <span className="min-w-0 whitespace-pre-wrap break-words">{o.text}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn" disabled={index === 0} onClick={() => go(index - 1)}>
              <ArrowLeft aria-hidden className="size-4" /> Previous
            </button>
            <button type="button" className="btn btn-main px-7" disabled={index === questions.length - 1} onClick={() => go(index + 1)}>
              Next <ArrowRight aria-hidden className="size-4" />
            </button>
            <button type="button" className="btn sm:ml-auto" aria-pressed={marked.includes(question.id)} onClick={toggleMark}>
              <Flag aria-hidden className={`size-4 text-[#c24a00] ${marked.includes(question.id) ? "fill-current" : ""}`} />
              {marked.includes(question.id) ? "Remove mark" : "Mark for review"}
            </button>
          </div>
          <NameMark who={who} />
        </section>

        <aside className="card p-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-extrabold">Your answer sheet</h2>
          <p className="text-sm text-soft">
            {answered} of {questions.length} answered
          </p>
          <ol className="mt-3 grid grid-cols-5 gap-3">
            {questions.map((q, i) => {
              const done = Boolean(answers[q.id]);
              const flag = marked.includes(q.id);
              return (
                <li key={q.id} className="relative flex justify-center">
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === index ? "step" : undefined}
                    aria-label={`Question ${i + 1}, ${done ? "answered" : "not answered"}${flag ? ", marked for review" : ""}`}
                    className={`bubble size-11 ${done ? "bubble-on" : ""} ${i === index ? "ring-3 ring-sun ring-offset-2" : ""}`}
                  >
                    {i + 1}
                  </button>
                  {flag && (
                    <span aria-hidden className="absolute -top-2 right-0 rounded-md bg-[#c24a00] px-1.5 text-sm font-bold text-white ring-2 ring-white">
                      ?
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <ul className="mt-4 space-y-1 text-sm text-soft">
            <li>Filled: answered</li>
            <li>Empty: not answered</li>
            <li>With a ? mark: look at it again</li>
          </ul>
          <button type="button" className="btn btn-go mt-5 w-full" onClick={() => dialog.current?.showModal()}>
            <Send aria-hidden className="size-5" /> Submit test
          </button>
          <p className="mt-3 hidden text-sm text-soft lg:block">
            Keyboard: A to D to choose, left and right arrows to move.
          </p>
        </aside>
      </div>
      )}

      <dialog ref={dialog} aria-labelledby="confirm" className="modal">
        <h2 id="confirm" className="text-2xl font-extrabold">
          Submit your test?
        </h2>
        <p className="mt-2">
          {unanswered === 0
            ? "You have answered every question."
            : `${unanswered} ${unanswered === 1 ? "question is" : "questions are"} not answered.`}{" "}
          You cannot change your answers after this.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className="btn btn-main" onClick={() => void finish(false)}>
            Yes, submit
          </button>
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>
            Go back
          </button>
        </div>
      </dialog>

      {finishing && (
        <div role="alert" className="hero fixed inset-0 z-20 flex items-center justify-center p-6 text-center">
          <p className="text-2xl font-extrabold">Submitting your test. Keep this page open.</p>
        </div>
      )}
      </div>
    </div>
  );
}
