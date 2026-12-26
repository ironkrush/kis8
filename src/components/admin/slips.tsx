"use client";
import { useEffect, useState } from "react";
import type { Slip } from "@/app/admin/actions";

/** PINs exist only on this screen. They are not stored anywhere in a readable form. */
export function Slips({ slips, onDone }: { slips: Slip[]; onDone: () => void }) {
  const [printed, setPrinted] = useState(false);
  useEffect(() => {
    if (printed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [printed]);

  return (
    <section>
      <div className="no-print">
        <h1 className="text-2xl font-bold">PIN slips</h1>
        <p className="alert mt-3">
          <strong>Print or save these now.</strong> The PINs are shown only once. If you leave without them, you will
          have to reset the PINs.
        </p>
        <div className="my-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-main"
            onClick={() => {
              window.print();
              setPrinted(true);
            }}
          >
            Print {slips.length} {slips.length === 1 ? "slip" : "slips"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (window.confirm("Do you have the PINs? They cannot be shown again.")) onDone();
            }}
          >
            Done
          </button>
        </div>
      </div>
      <ul className="grid gap-0 sm:grid-cols-2 print:grid-cols-2">
        {slips.map((s) => (
          <li
            key={`${s.section}-${s.roll_no}`}
            className="flex h-[52mm] break-inside-avoid flex-col justify-between border border-dashed border-soft p-4"
          >
            <p className="text-lg font-bold">{s.name}</p>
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
