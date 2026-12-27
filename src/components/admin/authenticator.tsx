"use client";
import { Printer } from "lucide-react";
import { useActionState } from "react";
import { finishApp, startApp } from "@/app/admin/actions";
import { CodeField } from "@/components/admin/login-form";

/** Connects Google Authenticator: proof, QR code, first code, backup code. */
export function Authenticator({ connected }: { connected: boolean }) {
  const [started, start, starting] = useActionState(startApp, {});
  const [finished, finish, finishing] = useActionState(finishApp, {});

  if (finished.backup)
    return (
      <div className="card mt-5 max-w-xl space-y-4 p-6">
        <p className="text-lg font-extrabold text-leaf">Your app is connected.</p>
        <p>
          This is your <b>backup code</b>. It logs you in when you do not have your phone. Write it down and keep it at home. It is shown only
          now, and it replaces your old password.
        </p>
        <p data-testid="backup" className="rounded-xl border-2 border-dashed border-line bg-page p-4 text-center text-xl font-extrabold tracking-wider">
          {finished.backup}
        </p>
        <button type="button" className="btn no-print" onClick={() => window.print()}>
          <Printer aria-hidden className="size-4" /> Print
        </button>
      </div>
    );

  if (started.setup) {
    const { path, size, key, sealed } = started.setup;
    return (
      <form action={finish} className="card mt-5 max-w-xl space-y-4 p-6">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Open Google Authenticator on your phone.</li>
          <li>
            Tap <b>+</b>, then <b>Scan a QR code</b>, and point it at this picture.
          </li>
          <li>Type the 6 digits that the app shows for Kizbo.</li>
        </ol>
        <svg role="img" aria-label="QR code for your authenticator app" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto w-56 bg-white">
          <path d={path} />
        </svg>
        <details>
          <summary className="cursor-pointer font-bold text-violet">I cannot scan it</summary>
          <p className="mt-2">
            In the app choose <b>Enter a setup key</b>, name it Kizbo, and type:
          </p>
          <p data-testid="setup-key" className="mt-1 font-mono font-bold break-words">
            {key}
          </p>
        </details>
        <input type="hidden" name="sealed" value={sealed} />
        <CodeField label="6-digit code" />
        <div aria-live="polite">{finished.error && <p className="alert">{finished.error}</p>}</div>
        <button className="btn btn-main" disabled={finishing}>
          {finishing ? "Checking..." : "Connect"}
        </button>
      </form>
    );
  }

  return (
    <form action={start} className="card mt-5 max-w-xl space-y-4 p-6">
      <label className="block">
        <span className="font-bold">{connected ? "Code from your app, or your backup code" : "Your current password"}</span>
        <input name="proof" type="password" autoComplete="off" required className="field mt-1 w-full" />
      </label>
      <div aria-live="polite">{started.error && <p className="alert">{started.error}</p>}</div>
      <button className="btn btn-main" disabled={starting}>
        {connected ? "Connect a new phone" : "Connect my phone"}
      </button>
    </form>
  );
}
