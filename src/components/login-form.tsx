"use client";
import { useActionState, useState } from "react";
import { login } from "@/app/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  const [section, setSection] = useState("");
  const [roll, setRoll] = useState("");

  return (
    <form action={action} className="mt-5 space-y-6">
      <fieldset>
        <legend className="font-bold">1. Your section</legend>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {["A", "B", "C"].map((s) => (
            <label
              key={s}
              className={`flex min-h-20 cursor-pointer items-center justify-center rounded-2xl border-2 text-2xl font-black has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-violet ${
                section === s ? "border-violet bg-violet text-white" : "border-line bg-wash text-brand hover:border-violet"
              }`}
            >
              <input
                type="radio"
                name="section"
                value={s}
                // Not "checked": the form is cleared after a wrong PIN, and this keeps the section chosen.
                defaultChecked={section === s}
                onChange={() => setSection(s)}
                className="sr-only"
              />
              8-{s}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="font-bold">2. Roll number</span>
          <input
            name="roll"
            inputMode="numeric"
            pattern="[0-9]{1,3}"
            title="Numbers only"
            autoComplete="off"
            required
            value={roll}
            onChange={(e) => setRoll(e.target.value)}
            className="field mt-2 min-h-14 w-full text-2xl font-bold"
          />
        </label>
        <label className="block">
          <span className="font-bold">3. PIN</span>
          <input
            name="pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4}"
            title="4 numbers"
            maxLength={4}
            autoComplete="off"
            required
            className="field mt-2 min-h-14 w-full text-2xl font-bold tracking-[0.4em]"
          />
        </label>
      </div>
      <div aria-live="polite">{state.error && <p className="alert">{state.error}</p>}</div>
      <button className="btn btn-go w-full" disabled={pending}>
        {pending ? "Checking..." : "Start"}
      </button>
    </form>
  );
}
