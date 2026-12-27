"use client";
import { useActionState } from "react";
import { loginWithCode, loginWithPassword } from "@/app/admin/actions";

/** One field for the 6 digits of the app. It sends itself after the last digit. */
export function CodeField({ label }: { label: string }) {
  return (
    <label className="block">
      <span className="font-bold">{label}</span>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        required
        autoFocus
        className="field mt-1 w-full text-center text-2xl font-extrabold tracking-[0.4em]"
        onChange={(e) => /^\d{3} ?\d{3}$/.test(e.target.value) && e.target.form?.requestSubmit()}
      />
    </label>
  );
}

function PasswordLogin({ label }: { label: string }) {
  const [state, action, pending] = useActionState(loginWithPassword, {});
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="font-bold">{label}</span>
        <input name="password" type="password" autoComplete="current-password" required className="field mt-1 w-full" />
      </label>
      <div aria-live="polite">{state.error && <p className="alert">{state.error}</p>}</div>
      <button className="btn btn-go w-full" disabled={pending}>
        {pending ? "Checking..." : `Log in with ${label.toLowerCase()}`}
      </button>
    </form>
  );
}

function CodeLogin() {
  const [state, action, pending] = useActionState(loginWithCode, {});
  return (
    <form action={action} className="space-y-4">
      <CodeField label="6-digit code from your authenticator app" />
      <div aria-live="polite">{state.error && <p className="alert">{state.error}</p>}</div>
      <button className="btn btn-go w-full" disabled={pending}>
        {pending ? "Checking..." : "Log in"}
      </button>
    </form>
  );
}

export function AdminLoginForm({ app }: { app: boolean }) {
  if (!app)
    return (
      <div className="mt-6">
        <PasswordLogin label="Password" />
      </div>
    );
  return (
    <div className="mt-6">
      <CodeLogin />
      <details className="mt-6 border-t border-line pt-4">
        <summary className="cursor-pointer font-bold text-violet">I don&apos;t have my phone</summary>
        <div className="mt-4">
          <PasswordLogin label="Backup code" />
        </div>
      </details>
    </div>
  );
}
