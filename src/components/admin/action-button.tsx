"use client";
import { useState, useTransition } from "react";
import type { Reply } from "@/app/admin/actions";

/** Runs an admin action, asks first if `confirm` is given, and shows what happened. */
export function ActionButton({
  action,
  children,
  confirm: question,
  className = "btn",
}: {
  action: () => Promise<Reply>;
  children: React.ReactNode;
  confirm?: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [reply, setReply] = useState<Reply>({});
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (question && !window.confirm(question)) return;
          start(async () => setReply(await action()));
        }}
      >
        {children}
      </button>
      <span role="status">{reply.error ?? reply.ok}</span>
    </span>
  );
}
