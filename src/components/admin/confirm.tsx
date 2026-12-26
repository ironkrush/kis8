"use client";
import { useEffect, useRef } from "react";

/** Asks before something important. Opens as soon as it is on the page. */
export function Confirm({ question, onYes, onClose }: { question: string; onYes: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label="Please confirm" onClose={onClose} className="modal">
      <p className="text-lg font-bold">{question}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" className="btn" onClick={() => ref.current?.close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-main"
          onClick={() => {
            onYes();
            ref.current?.close();
          }}
        >
          Yes, continue
        </button>
      </div>
    </dialog>
  );
}
