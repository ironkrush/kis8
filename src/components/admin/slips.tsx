"use client";
import { ArrowLeft, Printer } from "lucide-react";
import type { AdminStudent } from "@/components/admin/students";

export function Slips({ students, onDone }: { students: AdminStudent[]; onDone: () => void }) {
  return (
    <section>
      <div className="no-print">
        <button type="button" className="link" onClick={onDone}>
          <ArrowLeft aria-hidden className="size-4" /> Back to students
        </button>
        <h1 className="page-title">PIN slips</h1>
        <p className="mt-1 text-soft">Print, cut along the lines, and give each student their own slip.</p>
        <button type="button" className="btn btn-main my-4" onClick={() => window.print()}>
          <Printer aria-hidden className="size-4" /> Print {students.length} {students.length === 1 ? "slip" : "slips"}
        </button>
      </div>
      <ul className="grid bg-white sm:grid-cols-2 print:grid-cols-2">
        {students.map((s) => (
          <li key={s.id} className="flex h-[52mm] break-inside-avoid flex-col justify-between border border-dashed border-soft p-4">
            <p className="text-lg leading-tight font-bold">{s.name}</p>
            <p>
              Section <strong>8-{s.section}</strong>, roll number <strong>{s.roll_no}</strong>
            </p>
            <p className="text-lg">
              PIN <strong className="font-mono text-2xl tracking-widest">{s.pin}</strong>
            </p>
            <p className="text-sm">{window.location.origin}</p>
            <p className="text-sm">Keep your PIN secret.</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
