"use client";
import { useActionState, useState, useTransition } from "react";
import {
  addStudent,
  editStudent,
  importStudents,
  type PinReply,
  previewStudents,
  resetPins,
  setActive,
  type Slip,
  unlockStudent,
} from "@/app/admin/actions";
import { ActionButton } from "@/components/admin/action-button";
import { Slips } from "@/components/admin/slips";

export type AdminStudent = {
  id: string;
  name: string;
  section: string;
  roll_no: number;
  active: boolean;
  locked: boolean;
};

function Fields({ student }: { student?: Partial<AdminStudent> }) {
  return (
    <>
      <label>
        <span className="block text-sm">Section</span>
        <select name="section" defaultValue={student?.section ?? "A"} className="field">
          {["A", "B", "C"].map((s) => (
            <option key={s} value={s}>
              8-{s}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="block text-sm">Roll number</span>
        <input name="roll_no" type="number" min={1} max={999} required defaultValue={student?.roll_no} className="field w-24" />
      </label>
      <label>
        <span className="block text-sm">Name</span>
        <input name="name" required maxLength={100} autoComplete="off" defaultValue={student?.name} className="field w-60" />
      </label>
    </>
  );
}

function EditForm({ student, close }: { student: AdminStudent; close: () => void }) {
  const [state, action, pending] = useActionState(editStudent.bind(null, student.id), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 py-2">
      <Fields student={student} />
      <button className="btn btn-main" disabled={pending}>
        Save
      </button>
      <button type="button" className="btn" onClick={close}>
        Close
      </button>
      <span role="status">{state.error ?? state.ok}</span>
    </form>
  );
}

function ImportBox({ onSlips }: { onSlips: (r: PinReply) => void }) {
  const [text, setText] = useState("");
  const [check, setCheck] = useState<Awaited<ReturnType<typeof previewStudents>>>();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <div>
      <p>
        Choose a CSV file with the columns <code>section,roll_no,name</code>. In Excel, use Save As and choose CSV
        UTF-8.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="Student list, CSV file"
        className="field mt-2 max-w-full"
        onChange={(e) => {
          const file = e.target.files?.[0];
          setCheck(undefined);
          setError("");
          if (!file) return;
          start(async () => {
            const content = await file.text();
            setText(content);
            try {
              setCheck(await previewStudents(content));
            } catch {
              setError("This file could not be read. Check that it is a CSV file.");
            }
          });
        }}
      />
      <div aria-live="polite">
        {pending && <p className="mt-3">Working...</p>}
        {error && <p className="alert mt-3">{error}</p>}
        {check && check.errors.length > 0 && (
          <div className="alert mt-3">
            <p className="font-semibold">Fix these rows and choose the file again. Nothing has been added.</p>
            <ul className="mt-1 max-h-60 list-disc overflow-auto pl-5">
              {check.errors.map((e) => (
                <li key={`${e.row}${e.message}`}>
                  Row {e.row}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        {check && check.errors.length === 0 && (
          <div className="mt-3">
            <p className="font-semibold">{check.students.length} students ready. Check the list before adding.</p>
            <ul className="mt-1 max-h-60 overflow-auto border border-line p-3">
              {check.students.map((s) => (
                <li key={`${s.section}-${s.roll_no}`}>
                  8-{s.section} {s.roll_no}. {s.name}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-main mt-3"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const reply = await importStudents(text);
                  if (reply.slips) onSlips(reply);
                  else setError(reply.error ?? "");
                })
              }
            >
              Add {check.students.length} students and make PINs
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function Students({ students, section }: { students: AdminStudent[]; section: string }) {
  const [slips, setSlips] = useState<Slip[]>();
  const [editing, setEditing] = useState("");
  const [added, addAction, adding] = useActionState(async (prev: PinReply, form: FormData) => {
    const reply = await addStudent(prev, form);
    if (reply.slips) setSlips(reply.slips);
    return reply;
  }, {});
  const reset = async (target: Parameters<typeof resetPins>[0]) => {
    const reply = await resetPins(target);
    if (reply.slips) setSlips(reply.slips);
    return reply;
  };

  if (slips) return <Slips slips={slips} onDone={() => setSlips(undefined)} />;
  return (
    <>
      <h1 className="text-2xl font-bold">Students</h1>
      <details className="mt-4 rounded-md border-2 border-line px-4">
        <summary className="min-h-11 py-3 font-semibold">Import a class list</summary>
        <div className="pb-4">
          <ImportBox onSlips={(r) => setSlips(r.slips)} />
        </div>
      </details>
      <details className="mt-3 rounded-md border-2 border-line px-4">
        <summary className="min-h-11 py-3 font-semibold">Add one student</summary>
        <form action={addAction} className="flex flex-wrap items-end gap-3 pb-4">
          <Fields student={{ section }} />
          <button className="btn btn-main" disabled={adding}>
            Add and make PIN
          </button>
          {added.error && <p className="alert w-full">{added.error}</p>}
        </form>
      </details>

      <nav aria-label="Section" className="mt-6 flex gap-3">
        {["A", "B", "C"].map((s) => (
          <a key={s} href={`?section=${s}`} aria-current={s === section ? "page" : undefined} className={`btn ${s === section ? "btn-main" : ""}`}>
            8-{s}
          </a>
        ))}
      </nav>
      {students.length === 0 ? (
        <p className="mt-4">There are no students in 8-{section} yet. Import a class list or add one above.</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p>
              {students.filter((s) => s.active).length} active students in 8-{section}
            </p>
            <ActionButton
              action={() => reset({ section })}
              confirm={`Make new PINs for everyone in 8-${section}? Their old PINs stop working at once, and anyone taking a test is logged out.`}
            >
              Reset all PINs in 8-{section}
            </ActionButton>
          </div>
          <ul className="mt-3">
            {students.map((s) => (
              <li key={s.id} className="border-t border-line py-2">
                {editing === s.id ? (
                  <EditForm student={s} close={() => setEditing("")} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-5">
                    <span className="min-w-60 flex-1">
                      {s.roll_no}. <strong>{s.name}</strong>
                      {!s.active && <span className="text-soft"> (inactive)</span>}
                      {s.locked && <span className="font-semibold text-omr"> (locked)</span>}
                    </span>
                    {s.locked && (
                      <ActionButton className="link" action={unlockStudent.bind(null, s.id)}>
                        Unlock
                      </ActionButton>
                    )}
                    <button type="button" className="link" onClick={() => setEditing(s.id)}>
                      Edit
                    </button>
                    <ActionButton
                      className="link"
                      confirm={`Make a new PIN for ${s.name}? The old PIN stops working at once.`}
                      action={() => reset({ studentId: s.id })}
                    >
                      Reset PIN
                    </ActionButton>
                    <ActionButton
                      className="link"
                      confirm={s.active ? `Deactivate ${s.name}? They cannot log in. Their marks are kept.` : undefined}
                      action={setActive.bind(null, s.id, !s.active)}
                    >
                      {s.active ? "Deactivate" : "Activate"}
                    </ActionButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
