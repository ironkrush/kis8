"use client";
import { useActionState } from "react";
import { startTest } from "@/app/actions";

export function StartForm({ testId }: { testId: string }) {
  const [state, action, pending] = useActionState(startTest.bind(null, testId), {});
  return (
    <form action={action} className="mt-6">
      <div aria-live="polite">{state.error && <p className="alert mb-4">{state.error}</p>}</div>
      <button className="btn btn-main w-full text-xl sm:w-auto sm:px-10" disabled={pending}>
        {pending ? "Starting..." : "Start the test"}
      </button>
    </form>
  );
}
