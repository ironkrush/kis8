"use client";
import { useActionState } from "react";
import { changePassword } from "@/app/admin/actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  return (
    <form action={action} className="mt-6 max-w-sm space-y-4">
      <label className="block">
        <span className="font-semibold">Current password</span>
        <input name="current" type="password" autoComplete="current-password" required className="field mt-1 w-full" />
      </label>
      <label className="block">
        <span className="font-semibold">New password</span>
        <input name="next" type="password" autoComplete="new-password" minLength={12} required className="field mt-1 w-full" />
      </label>
      <label className="block">
        <span className="font-semibold">New password again</span>
        <input name="again" type="password" autoComplete="new-password" minLength={12} required className="field mt-1 w-full" />
      </label>
      <div aria-live="polite">
        {state.error && <p className="alert">{state.error}</p>}
        {state.ok && <p className="font-semibold">{state.ok}</p>}
      </div>
      <button className="btn btn-main" disabled={pending}>
        Change password
      </button>
    </form>
  );
}
