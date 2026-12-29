"use client";
import {
  Eye,
  EyeOff,
  KeyRound,
  LockOpen,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import {
  addStudent,
  editStudent,
  importStudents,
  previewStudents,
  type Reply,
  resetPins,
  setBlocked,
  unlockStudent,
} from "@/app/admin/actions";
import { ActionButton, ReplyNote } from "@/components/admin/action-button";
import { Slips } from "@/components/admin/slips";
import { browserClient } from "@/lib/supabase/browser";

export type AdminStudent = {
  id: string;
  name: string;
  section: string;
  roll_no: number;
  active: boolean;
  locked: boolean;
  pin: string | null;
};

function Fields({ student }: { student?: Partial<AdminStudent> }) {
  return (
    <>
      <label>
        <span className="block text-sm font-bold">Section</span>
        <select name="section" defaultValue={student?.section ?? "A"} className="field mt-1">
          {["A", "B", "C"].map((s) => (
            <option key={s} value={s}>
              8-{s}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="block text-sm font-bold">Roll number</span>
        <input name="roll_no" type="number" min={1} max={999} required defaultValue={student?.roll_no} className="field mt-1 w-24" />
      </label>
      <label>
        <span className="block text-sm font-bold">Name</span>
        <input name="name" required maxLength={100} autoComplete="off" defaultValue={student?.name} className="field mt-1 w-60" />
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
      <ReplyNote reply={state} />
    </form>
  );
}

function ImportBox() {
  const [text, setText] = useState("");
  const [check, setCheck] = useState<Awaited<ReturnType<typeof previewStudents>>>();
  const [reply, setReply] = useState<Reply>({});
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
          setReply({});
          if (!file) return;
          start(async () => {
            const content = await file.text();
            setText(content);
            try {
              setCheck(await previewStudents(content));
            } catch {
              setReply({ error: "This file could not be read. Check that it is a CSV file." });
            }
          });
        }}
      />
      <div aria-live="polite">
        {pending && <p className="mt-3">Working...</p>}
        {reply.error && <p className="alert mt-3">{reply.error}</p>}
        {reply.ok && <p className="mt-3 font-bold text-leaf">{reply.ok}</p>}
        {check && check.errors.length > 0 && (
          <div className="alert mt-3">
            <p className="font-bold">Fix these rows and choose the file again. Nothing has been added.</p>
            <ul className="mt-1 max-h-60 list-disc overflow-auto pl-5">
              {check.errors.map((e) => (
                <li key={`${e.row}${e.message}`}>
                  Row {e.row}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        {check && check.errors.length === 0 && !reply.ok && (
          <div className="mt-3">
            <p className="font-bold">{check.students.length} students ready. Check the list before adding.</p>
            <ul className="mt-1 max-h-60 overflow-auto rounded-xl border border-line p-3">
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
              onClick={() => start(async () => setReply(await importStudents(text)))}
            >
              Add {check.students.length} students and make PINs
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The PIN, with a "New" mark when it changes while the page is open. */
function Pin({ pin, show }: { pin: string | null; show: boolean }) {
  const [first] = useState(pin);
  if (!pin) return <span className="text-sm text-soft">Reset to see</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span
        data-testid="pin"
        className={`rounded-lg px-2.5 py-1 font-mono text-lg font-bold tracking-widest ${pin === first ? "bg-violet-wash text-violet" : "bg-leaf-wash text-leaf"}`}
      >
        {show ? pin : <span aria-label="Hidden">••••</span>}
      </span>
      {pin !== first && <span className="chip bg-leaf text-white">New</span>}
    </span>
  );
}

/** Loads the page's data again when a PIN changes anywhere, and every 15 seconds for locks and new names. */
function useLiveStudents() {
  const router = useRouter();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let soon: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(soon);
      soon = setTimeout(() => document.visibilityState === "visible" && router.refresh(), 300);
    };
    const client = browserClient();
    const channel = client
      .channel("student-pins")
      .on("postgres_changes", { event: "*", schema: "public", table: "student_pins" }, refresh)
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    const poll = setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(poll);
      clearTimeout(soon);
      document.removeEventListener("visibilitychange", refresh);
      void client.removeChannel(channel);
    };
  }, [router]);
  return live;
}

export function Students({ students, section }: { students: AdminStudent[]; section: string }) {
  const live = useLiveStudents();
  const [printing, setPrinting] = useState(false);
  const [showPins, setShowPins] = useState(true);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [added, addAction, adding] = useActionState(addStudent, {});

  if (printing) return <Slips students={students.filter((s) => s.active && s.pin)} onDone={() => setPrinting(false)} />;

  const find = search.trim().toLowerCase();
  const shown = students.filter((s) => !find || s.name.toLowerCase().includes(find) || String(s.roll_no) === find);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Students</h1>
          <p className="mt-1 flex items-center gap-2 text-soft">
            <span aria-hidden className={`size-2.5 rounded-full ${live ? "live-dot bg-leaf" : "bg-[#a9a3bd]"}`} />
            {live ? "Live. PINs update here by themselves." : "PINs update every 15 seconds."}
          </p>
        </div>
        <nav aria-label="Section" className="flex gap-1 rounded-2xl border border-line bg-paper p-1">
          {["A", "B", "C"].map((s) => (
            <Link
              key={s}
              href={`?section=${s}`}
              aria-current={s === section ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-xl px-5 font-extrabold ${s === section ? "bg-violet text-white" : "text-soft hover:bg-violet-wash"}`}
            >
              8-{s}
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-5 grid items-start gap-3 lg:grid-cols-2">
        <details className="card px-5">
          <summary className="flex min-h-14 items-center gap-3 font-bold">
            <UserPlus aria-hidden className="size-5 text-violet" /> Add one student
          </summary>
          <form action={addAction} className="flex flex-wrap items-end gap-3 pb-5">
            <Fields key={section} student={{ section }} />
            <button className="btn btn-main" disabled={adding}>
              Add and make PIN
            </button>
            {added.error && <p className="alert w-full">{added.error}</p>}
            {added.ok && <p className="w-full font-bold text-leaf">{added.ok}</p>}
          </form>
        </details>
        <details className="card px-5">
          <summary className="flex min-h-14 items-center gap-3 font-bold">
            <Upload aria-hidden className="size-5 text-violet" /> Import a class list
          </summary>
          <div className="pb-5">
            <ImportBox />
          </div>
        </details>
      </div>

      {students.length === 0 ? (
        <p className="card mt-5 p-8 text-center text-soft">
          There are no students in 8-{section} yet. Import a class list or add one above.
        </p>
      ) : (
        <section className="card mt-5">
          <div className="flex flex-wrap items-center gap-3 p-4">
            <label className="relative min-w-52 flex-1">
              <span className="sr-only">Find a student</span>
              <Search aria-hidden className="absolute top-3 left-3 size-5 text-soft" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or roll number"
                className="field w-full max-w-xs pl-10"
              />
            </label>
            <button type="button" className="btn" aria-pressed={!showPins} onClick={() => setShowPins(!showPins)}>
              {showPins ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
              {showPins ? "Hide PINs" : "Show PINs"}
            </button>
            <button type="button" className="btn" onClick={() => setPrinting(true)}>
              <Printer aria-hidden className="size-4" /> Print PIN slips
            </button>
            <ActionButton
              action={resetPins.bind(null, { section })}
              confirm={`Make new PINs for everyone in 8-${section}? Their old PINs stop working at once, and anyone taking a test is logged out.`}
            >
              <RefreshCw aria-hidden className="size-4" /> Reset all PINs in 8-{section}
            </ActionButton>
          </div>
          <p className="px-4 pb-3 text-sm text-soft">
            {students.filter((s) => s.active).length} students in 8-{section} can log in
          </p>
          <ul>
            {shown.map((s) => (
              <li key={s.id} className="border-t border-line px-4 py-2 hover:bg-[#fbf9ff]">
                {editing === s.id ? (
                  <EditForm student={s} close={() => setEditing("")} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-wash text-sm font-extrabold text-brand">
                      {s.roll_no}
                    </span>
                    <span className="min-w-44 flex-1 leading-tight">
                      <span className="sr-only">Roll {s.roll_no}. </span>
                      <strong>{s.name}</strong>
                      {!s.active && <span className="chip ml-2 bg-wash text-soft">Blocked</span>}
                      {s.locked && <span className="chip ml-2 bg-coral-wash text-coral">Locked</span>}
                      {s.locked && (
                        <ActionButton className="btn-small" action={unlockStudent.bind(null, s.id)}>
                          <LockOpen aria-hidden className="size-4" /> Unlock
                        </ActionButton>
                      )}
                    </span>
                    <span className="min-w-28">
                      <span className="sr-only">PIN </span>
                      <Pin pin={s.pin} show={showPins} />
                    </span>
                    <span className="flex flex-wrap items-center gap-x-1">
                      <ActionButton
                        className="btn-small"
                        confirm={`Make a new PIN for ${s.name}? The old PIN stops working at once.`}
                        action={resetPins.bind(null, { studentId: s.id })}
                      >
                        <KeyRound aria-hidden className="size-4" /> Reset PIN
                      </ActionButton>
                      <button type="button" className="btn-small" onClick={() => setEditing(s.id)}>
                        <Pencil aria-hidden className="size-4" /> Edit
                      </button>
                      <ActionButton
                        className="btn-small"
                        confirm={s.active ? `Block ${s.name}? They cannot log in, open lessons or take tests. Their marks are kept, and you can unblock them at any time.` : undefined}
                        action={setBlocked.bind(null, [s.id], s.active)}
                      >
                        {s.active ? <UserX aria-hidden className="size-4" /> : <UserCheck aria-hidden className="size-4" />}
                        {s.active ? "Block" : "Unblock"}
                      </ActionButton>
                    </span>
                  </div>
                )}
              </li>
            ))}
            {shown.length === 0 && <li className="border-t border-line p-5 text-soft">No student matches that search.</li>}
          </ul>
        </section>
      )}
    </>
  );
}
