"use client";
import { NotebookPen } from "lucide-react";
import { useActionState } from "react";
import { setHomework } from "@/app/admin/actions";
import { ReplyNote } from "@/components/admin/action-button";

type Chapter = { number: number; items: { value: string; label: string }[] };

export function HomeworkForm({ chapters, due }: { chapters: Chapter[]; due: string }) {
  const [reply, action, pending] = useActionState(setHomework, {});
  return (
    <form action={action} className="card mt-4 flex flex-wrap items-end gap-x-5 gap-y-4 p-5">
      <label className="min-w-0">
        <span className="mb-1 block text-sm font-bold">Lesson or test</span>
        <select name="what" required defaultValue="" className="field w-full max-w-96">
          <option value="" disabled>
            Choose one
          </option>
          {chapters.map((c) => (
            <optgroup key={c.number} label={`Chapter ${c.number}`}>
              {c.items.map((i) => (
                <option key={i.value} value={i.value}>
                  {i.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className="mb-1 text-sm font-bold">For</legend>
        <span className="flex gap-4">
          {["A", "B", "C"].map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="section" value={s} defaultChecked className="size-5 accent-violet" /> 8-{s}
            </label>
          ))}
        </span>
      </fieldset>
      <label>
        <span className="mb-1 block text-sm font-bold">Due</span>
        <input type="datetime-local" name="due" required defaultValue={due} className="field" />
      </label>
      <button className="btn btn-main" disabled={pending}>
        <NotebookPen aria-hidden className="size-4" /> Set homework
      </button>
      <ReplyNote reply={reply} />
      <p className="w-full text-sm text-soft">
        A test that is locked opens as home practice: students see its correct answers after each try, so choose a test that no section still has to take for
        marks. A test that is open already stays as it is.
      </p>
    </form>
  );
}
