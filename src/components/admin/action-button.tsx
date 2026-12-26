"use client";
import { useState, useTransition } from "react";
import type { Reply } from "@/app/admin/actions";
import { Confirm } from "@/components/admin/confirm";

/** What an action answered: green when it worked, red when it did not. */
export function ReplyNote({ reply }: { reply: Reply }) {
  return (
    <span role="status" className={`text-sm font-bold ${reply.error ? "text-coral" : "text-leaf"}`}>
      {reply.error ?? reply.ok}
    </span>
  );
}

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
  const [asking, setAsking] = useState(false);
  const [reply, setReply] = useState<Reply>({});
  const run = () => start(async () => setReply(await action()));
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={className} disabled={pending} onClick={() => (question ? setAsking(true) : run())}>
        {children}
      </button>
      {asking && question && <Confirm question={question} onYes={run} onClose={() => setAsking(false)} />}
      <ReplyNote reply={reply} />
    </span>
  );
}
