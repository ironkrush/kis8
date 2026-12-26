"use client";
import { useActionState } from "react";
import { adminLogin } from "@/app/admin/actions";

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLogin, {});
  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block">
        <span className="font-semibold">Email</span>
        <input name="email" type="email" autoComplete="username" required className="field mt-1 w-full" />
      </label>
      <label className="block">
        <span className="font-semibold">Password</span>
        <input name="password" type="password" autoComplete="current-password" required className="field mt-1 w-full" />
      </label>
      <div aria-live="polite">{state.error && <p className="alert">{state.error}</p>}</div>
      <button className="btn btn-main w-full" disabled={pending}>
        {pending ? "Checking..." : "Log in"}
      </button>
    </form>
  );
}
