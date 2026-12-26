"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AttemptView } from "@/lib/types";

const LETTERS = "ABCD";
const RETRY_MS = 2000;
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
export function TestRunner({ view }: { view: AttemptView }) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return ready ? <Runner view={view} /> : <p className="p-6">Opening your test...</p>;
}

function Runner({ view }: { view: AttemptView }) {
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
    } catch {}
    router.replace(`/attempt/${view.id}/result`);
  }, [key, router, view.id]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (sending.current || finished.current) return;
    const batch = { ...pending.current };
    if (Object.keys(batch).length === 0) return setSaveState("saved");
    sending.current = true;
    let again = false;
    try {
      const res = await post(`${url}/answers`, { answers: toList(batch) });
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
  }, [key, showResult, url]);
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
          const res = await post(`${url}/submit`, { answers: toList(pending.current), auto });
          if (res.status === 401) {
            finished.current = false;
            setFinishing(false);
            return setSaveState("logged_out");
          }
          if (res.ok) return showResult();
          if (res.status === 404) return router.replace("/home");
          if (res.status === 400) pending.current = {}; // damaged data in the browser must not block submitting
        } catch {}
        await new Promise((r) => setTimeout(r, RETRY_MS));
      }
    },
    [router, showResult, url],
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
      if (left === 0) void finish(true);
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [finish, view.remaining_ms]);

  // Ask the server for the real time left on opening, and when the computer wakes or reconnects.
  useEffect(() => {
    const sync = async () => {
      if (document.visibilityState !== "visible" || finished.current) return;
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 401) return setSaveState("logged_out");
        const body = (await res.json()) as { status?: string; remaining_ms?: number };
        if (body.status && body.status !== "in_progress") return showResult();
        if (body.remaining_ms !== undefined) deadline.current = performance.now() + body.remaining_ms;
        void flushRef.current();
      } catch {
        // Offline. The countdown carries on and saving retries by itself.
      }
    };
    void sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
      clearTimeout(timer.current);
    };
  }, [showResult, url]);

  const question = questions[index];
  const choose = useCallback(
    (option: string) => {
      if (finished.current) return;
      setAnswers((a) => ({ ...a, [question.id]: option }));
      pending.current = { ...pending.current, [question.id]: option };
      store(key, { ...load(key), pending: pending.current });
      setSaveState((s) => (s === "saved" ? "saving" : s));
      void flushRef.current();
    },
    [key, question.id],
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
      if (e.ctrlKey || e.metaKey || e.altKey || dialog.current?.open) return;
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
  }, [choose, go, index, question]);

  const unanswered = questions.filter((q) => !answers[q.id]).length;
  const low = remaining <= 60_000;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-10">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line bg-paper py-2">
        <div>
          <p className="text-sm text-soft">Chapter {view.chapter_number}</p>
          <h1 className="font-semibold">{view.title}</h1>
        </div>
        <p
          className={`rounded-md border-2 px-3 py-1 font-mono text-xl font-bold ${low ? "border-omr bg-omr text-white" : "border-ink"}`}
        >
          <span className="sr-only">Time left </span>
          <span data-testid="clock">{clock(remaining)}</span>
        </p>
      </header>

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

      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_17rem]">
        <section aria-label={`Question ${index + 1} of ${questions.length}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-omr">
              Question {index + 1} of {questions.length}
            </p>
            <p role="status" className={saveState === "retrying" ? "font-semibold text-omr" : "text-soft"}>
              {saveState === "retrying" ? "Not saved yet, retrying" : saveState === "saving" ? "Saving..." : saveState === "saved" ? "Saved" : ""}
            </p>
          </div>
          <h2 id="prompt" className="mt-2 whitespace-pre-line text-xl font-medium">
            {question.prompt}
          </h2>
          {question.code && <pre className="code mt-3">{question.code}</pre>}

          <div role="radiogroup" aria-labelledby="prompt" className="mt-4 space-y-2">
            {question.options.map((o, i) => {
              const on = answers[question.id] === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => choose(o.id)}
                  className={`flex min-h-14 w-full items-center gap-4 rounded-md border-2 px-3 py-2 text-left ${on ? "border-ink bg-wash" : "border-line hover:border-soft"}`}
                >
                  <span className={`bubble ${on ? "bubble-on" : ""}`}>{LETTERS[i]}</span>
                  <span className="min-w-0 whitespace-pre-wrap break-words">{o.text}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn" disabled={index === 0} onClick={() => go(index - 1)}>
              Previous
            </button>
            <button type="button" className="btn" disabled={index === questions.length - 1} onClick={() => go(index + 1)}>
              Next
            </button>
            <button type="button" className="btn" aria-pressed={marked.includes(question.id)} onClick={toggleMark}>
              {marked.includes(question.id) ? "Remove mark" : "Mark for review"}
            </button>
          </div>
        </section>

        <aside>
          <h2 className="font-semibold">Your answer sheet</h2>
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
                    className={`bubble size-11 ${done ? "bubble-on" : ""} ${i === index ? "ring-3 ring-ink ring-offset-2" : ""}`}
                  >
                    {i + 1}
                  </button>
                  {flag && (
                    <span aria-hidden className="absolute -top-2 right-0 rounded bg-omr px-1.5 text-sm font-bold text-white ring-2 ring-white">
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
          <button type="button" className="btn btn-main mt-5 w-full" onClick={() => dialog.current?.showModal()}>
            Submit test
          </button>
          <p className="mt-3 hidden text-sm text-soft lg:block">
            Keyboard: A to D to choose, left and right arrows to move.
          </p>
        </aside>
      </div>

      <dialog ref={dialog} aria-labelledby="confirm" className="m-auto w-[min(92vw,26rem)] rounded-md border-2 border-ink p-6 text-ink backdrop:bg-ink/50">
        <h2 id="confirm" className="text-xl font-bold">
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
        <div role="alert" className="fixed inset-0 z-20 flex items-center justify-center bg-paper p-6 text-center">
          <p className="text-xl font-semibold">Submitting your test. Keep this page open.</p>
        </div>
      )}
    </div>
  );
}
