"use client";
import { ArrowLeft, ArrowRight, CloudOff, Lock, Maximize } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";

const message = z.object({
  kizbo: z.literal("place"),
  place: z.object({
    spot: z.string(),
    label: z.string(),
    seen: z.array(z.string()),
    total: z.number(),
    state: z.record(z.string(), z.unknown()),
  }),
});
type Place = z.infer<typeof message>["place"];

const CLOSED = {
  locked: ["Lessons are locked during a test", "Finish your test first. Then you can carry on from the same place.", "/home", "Go to my chapters"],
  not_found: ["This lesson is not open for your section now", "Your teacher can open it again.", "/home", "Go to my chapters"],
  logged_out: ["Please log in again", "Your place in this lesson was saved.", "/", "Log in"],
} as const;

/** A lesson that fills the window. For a student (`track`), every new step is saved. */
export function LessonFrame({ id, title, back, src, track }: { id: string; title: string; back: string; src: string; track: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);
  const [closed, setClosed] = useState<keyof typeof CLOSED | null>(null);

  useEffect(() => {
    if (!track || closed) return;
    let waiting: Place | null = null;
    let busy = false;
    let stopped = false;

    const save = async (leaving = false) => {
      if ((busy && !leaving) || stopped) return;
      busy = true;
      const place = waiting;
      waiting = null;
      try {
        const res = await fetch(`/api/lessons/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(place ? { place } : {}),
          keepalive: leaving,
        });
        const { result } = (await res.json()) as { result: string };
        if (stopped) return;
        if (result in CLOSED) return setClosed(result as keyof typeof CLOSED);
        if (res.status >= 500) throw new Error();
        setOffline(false);
      } catch {
        waiting ??= place;
        if (!stopped) setOffline(true);
        return;
      } finally {
        busy = false;
      }
      if (waiting) void save();
    };

    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = message.safeParse(e.data);
      if (!m.success) return;
      waiting = m.data.place;
      setPct(Math.round((100 * waiting.seen.length) / Math.max(1, waiting.total)));
      void save();
    };
    // Also notices a test that was started on another computer, and sends what could not be sent before.
    const look = () => document.visibilityState === "visible" && void save();
    const leave = () => waiting && void save(true);
    window.addEventListener("message", onMessage);
    // "*" because the lesson runs in a sandbox and has no address of its own. The question holds nothing private.
    frame.current?.contentWindow?.postMessage({ kizbo: "ask" }, "*");
    document.addEventListener("visibilitychange", look);
    window.addEventListener("pagehide", leave);
    const timer = setInterval(look, 20_000);
    return () => {
      leave();
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("pagehide", leave);
    };
  }, [id, track, closed]);

  if (closed) {
    const [heading, text, href, button] = CLOSED[closed];
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
        <Lock aria-hidden className="size-12 text-violet" />
        <h1 className="page-title mt-4">{heading}</h1>
        <p className="mt-2 text-soft">{text}</p>
        {/* A full page load, so nothing of the lesson stays behind. */}
        <a href={href} className="btn btn-main mt-6">
          {button}
        </a>
      </main>
    );
  }
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-paper px-2 sm:px-4">
        <Link href={back} className="link shrink-0">
          <ArrowLeft aria-hidden className="size-4" /> {track ? "Chapters" : "Lessons"}
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-extrabold">{title}</h1>
        {offline && (
          <span role="status" className="chip bg-amber-wash text-amber">
            <CloudOff aria-hidden className="size-4" /> Not saved, retrying
          </span>
        )}
        {pct !== null && pct >= 100 && (
          <Link href="/home" className="btn-small shrink-0">
            What next? <ArrowRight aria-hidden className="size-4" />
          </Link>
        )}
        {pct !== null && <span className="chip bg-violet-wash text-violet">{pct}% opened</span>}
        <button type="button" className="btn-small" aria-label="Full screen" onClick={() => void frame.current?.requestFullscreen?.().catch(() => {})}>
          <Maximize aria-hidden className="size-4" /> <span className="hidden sm:inline">Full screen</span>
        </button>
      </header>
      <iframe
        ref={frame}
        src={src}
        title={title}
        sandbox="allow-scripts allow-popups allow-forms allow-modals"
        allow="fullscreen; autoplay"
        className="min-h-0 w-full flex-1 border-0 bg-white"
        // So the arrow keys work without a click first.
        onLoad={() => frame.current?.focus()}
      />
    </div>
  );
}
