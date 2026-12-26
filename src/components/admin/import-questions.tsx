"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { importQuestions, previewQuestions, type Reply } from "@/app/admin/actions";

export function ImportQuestions() {
  const [text, setText] = useState("");
  const [check, setCheck] = useState<Awaited<ReturnType<typeof previewQuestions>>>();
  const [reply, setReply] = useState<Reply>({});
  const [pending, start] = useTransition();
  return (
    <div className="card mt-5 p-5 sm:p-6">
      <input
        type="file"
        accept=".json,application/json"
        aria-label="Question file, JSON"
        className="field max-w-full"
        onChange={(e) => {
          const file = e.target.files?.[0];
          setCheck(undefined);
          setReply({});
          if (!file) return;
          start(async () => {
            const content = await file.text();
            setText(content);
            try {
              setCheck(await previewQuestions(content));
            } catch {
              setReply({ error: "This file could not be read. It may be too large." });
            }
          });
        }}
      />
      <div aria-live="polite">
        {pending && <p className="mt-3">Working...</p>}
        {reply.error && <p className="alert mt-3">{reply.error}</p>}
        {reply.ok && (
          <p className="mt-3 font-bold">
            {reply.ok}{" "}
            <Link href="/admin/tests" className="link">
              See the tests
            </Link>
          </p>
        )}
      </div>
      {check && check.errors.length > 0 && (
        <div className="alert mt-4">
          <p className="font-bold">Fix these and choose the file again. Nothing has been imported.</p>
          <ul className="mt-1 list-disc pl-5">
            {check.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {check?.file && !reply.ok && (
        <div className="mt-4">
          <h2 className="text-lg font-bold">
            Chapter {check.file.chapter.number}: {check.file.chapter.title}
          </h2>
          {check.file.tests.map((t) => (
            <details key={t.number} className="mt-2 rounded-xl border border-line px-4">
              <summary className="min-h-11 py-2 font-bold">
                Test {t.number}: {t.title}, {t.level}, {t.questions.length} questions, {t.duration_minutes} minutes
              </summary>
              <ol className="list-decimal space-y-3 pb-4 pl-6">
                {t.questions.map((q, i) => (
                  <li key={i}>
                    <p className="whitespace-pre-line">{q.prompt}</p>
                    {q.code && <pre className="code my-1">{q.code}</pre>}
                    <p className="text-soft">
                      {q.options.map((o, n) => `${"ABCD"[n]}. ${o}`).join("   ")} | Answer: {q.answer}
                    </p>
                  </li>
                ))}
              </ol>
            </details>
          ))}
          <button
            type="button"
            className="btn btn-main mt-4"
            disabled={pending}
            onClick={() => start(async () => setReply(await importQuestions(text)))}
          >
            Import as drafts
          </button>
          <p className="mt-2 text-soft">A draft with the same chapter and test number is replaced.</p>
        </div>
      )}
    </div>
  );
}
