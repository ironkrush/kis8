"use client";
import { useActionState, useEffect } from "react";
import { startTest } from "@/app/actions";
import { enterFullScreen, leaveFullScreen } from "@/lib/full-screen";

export function StartForm({ testId, fullScreen }: { testId: string; fullScreen: boolean }) {
  const [state, action, pending] = useActionState(startTest.bind(null, testId), {});
  useEffect(() => {
    if (state.error) leaveFullScreen();
  }, [state]);
  return (
    <form action={action} className="mt-6">
      <div aria-live="polite">{state.error && <p className="alert mb-4">{state.error}</p>}</div>
      <button className="btn btn-go w-full" disabled={pending} onClick={() => void (fullScreen && enterFullScreen())}>
        {pending ? "Starting..." : fullScreen ? "Start the test" : "Start the practice"}
      </button>
    </form>
  );
}
