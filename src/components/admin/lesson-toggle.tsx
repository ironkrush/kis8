"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState, useTransition } from "react";
import { type Reply, showLesson } from "@/app/admin/actions";
import { ReplyNote } from "@/components/admin/action-button";

/** Shows a lesson to each section, or hides it. */
export function LessonToggles({ lessonId, title, visible }: { lessonId: string; title: string; visible: Record<string, boolean> }) {
  const [reply, setReply] = useState<Reply>({});
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-wrap items-center gap-2">
      {Object.entries(visible).map(([section, on]) => (
        <button
          key={section}
          type="button"
          disabled={pending}
          aria-pressed={on}
          aria-label={`${title}: ${on ? "shown to" : "hidden from"} 8-${section}`}
          className={`btn ${on ? "border-leaf/40 bg-leaf-wash text-leaf" : "text-soft"}`}
          onClick={() => start(async () => setReply(await showLesson(lessonId, section, !on)))}
        >
          {on ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />} 8-{section}: {on ? "shown" : "hidden"}
        </button>
      ))}
      <ReplyNote reply={reply} />
    </span>
  );
}
