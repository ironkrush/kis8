"use client";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { enterFullScreen } from "@/lib/full-screen";

export const MAX_LEAVES = 3; // the same number is in count_leaves() in the database
/** How long being away is not counted. The same numbers are in leave_grace_ms() in the database. */
const GRACE_MS = { tab: 3000, window: 3000, fullscreen: 10_000, closed: 15_000 };
type Reason = keyof typeof GRACE_MS;
type Report = { leave: string; reason: Reason; away_ms: number; back: boolean };
export type GuardState = "opening" | "moved" | "away" | "small" | "ok";

const RETRY_MS = 2000;
const BLOCKED_WITH_CTRL = "acxvpsuijwtn";

const read = <T,>(storage: Storage, key: string, fallback: T): T => {
  try {
    return (JSON.parse(storage.getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (storage: Storage, key: string, value: unknown) => {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows can refuse storage.
  }
};

/**
 * With `watch` off (home practice) it only makes sure that one tab at a time holds the test.
 *
 * Keeps a student inside the test. It notices when they leave the tab, the window or full screen,
 * tells the server, and lets only one tab at a time hold the test. The server does the counting.
 */
export function useGuard({
  attemptId,
  watch,
  finished,
  onFinished,
  onLoggedOut,
}: {
  attemptId: string;
  watch: boolean;
  finished: RefObject<boolean>;
  onFinished: () => void;
  onLoggedOut: () => void;
}) {
  const [runner] = useState(() => crypto.randomUUID());
  const [opened, setOpened] = useState(false);
  const [moved, setMoved] = useState(false);
  const [away, setAway] = useState(false);
  const [full, setFull] = useState(() => document.fullscreenElement !== null || !document.fullscreenEnabled);
  const [leaves, setLeaves] = useState(0);

  const live = useRef(false); // opened, and not moved: this tab holds the test
  const url = `/api/attempts/${attemptId}/watch`;
  const runnerKey = `kis8:runner:${attemptId}`;
  const unsentKey = `kis8:left:${attemptId}`;

  const lose = useCallback(() => {
    live.current = false;
    setMoved(true);
  }, []);

  /** False when it has to be sent again. */
  const send = useCallback(
    async (body: object): Promise<boolean> => {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ runner, ...body }),
          keepalive: true, // still sent when the page is closing
        });
        if (res.status === 401) {
          onLoggedOut();
          return false;
        }
        const reply = (await res.json()) as { result: string; leaves?: number };
        if (reply.result === "finished") onFinished();
        else if (reply.result === "moved") lose();
        else if (reply.result === "ok") setLeaves(reply.leaves ?? 0);
        else return res.status < 500;
        return true;
      } catch {
        return false;
      }
    },
    [lose, onFinished, onLoggedOut, runner, url],
  );

  // Take over the test, so that any other tab or computer stops.
  useEffect(() => {
    let stopped = false;
    void (async () => {
      const previous = read<string | undefined>(sessionStorage, runnerKey, undefined);
      while (!stopped && !(await send({ open: true, previous })))
        await new Promise((r) => setTimeout(r, RETRY_MS));
      if (stopped || finished.current) return;
      write(sessionStorage, runnerKey, runner);
      live.current = true;
      setOpened(true);
    })();
    return () => {
      stopped = true;
    };
  }, [finished, runner, runnerKey, send]);

  useEffect(() => {
    if (!opened || !watch) return;
    let current: { id: string; reason: Reason; since: number; timer: ReturnType<typeof setTimeout> } | undefined;
    // Absences the server has not heard about yet, because the network was down.
    let unsent = read<Report[]>(localStorage, unsentKey, []);

    const report = async (r: Report) => {
      if (!(await send(r)) && r.back) {
        unsent = [...unsent.filter((x) => x.leave !== r.leave), r].slice(-50);
        write(localStorage, unsentKey, unsent);
      }
    };
    const sendAgain = async () => {
      const batch = unsent;
      unsent = [];
      for (const r of batch) await report(r);
      if (batch.length) write(localStorage, unsentKey, unsent);
    };
    const leave = (reason: Reason) => {
      if (finished.current || !live.current) return;
      if (current) {
        // Leaving full screen has the longer limit, so going to another window starts a new one.
        if (current.reason !== "fullscreen" || reason === "fullscreen") return;
        comeBack();
      }
      const id = crypto.randomUUID();
      const since = performance.now();
      const now = (back: boolean): Report => ({ leave: id, reason, away_ms: Math.round(performance.now() - since), back });
      current = { id, reason, since, timer: setTimeout(() => void report(now(false)), GRACE_MS[reason] + 50) };
      setAway(true);
      void report(now(false));
    };
    const comeBack = () => {
      if (!current) return;
      clearTimeout(current.timer);
      const { id, reason, since } = current;
      current = undefined;
      setAway(false);
      if (!finished.current)
        void report({ leave: id, reason, away_ms: Math.round(performance.now() - since), back: true });
    };

    const onVisibility = () => (document.visibilityState === "hidden" ? leave("tab") : comeBack());
    const onBlur = () => {
      if (!document.hasFocus()) leave("window");
    };
    const onFocus = () => {
      if (current?.reason !== "fullscreen") comeBack();
    };
    const onFullScreen = () => {
      const on = document.fullscreenElement !== null;
      setFull(on);
      if (!on) leave("fullscreen");
      else if (current?.reason === "fullscreen") comeBack();
    };
    const onPageHide = () => leave("closed");
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    const block = (e: Event) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      const ctrl = (e.ctrlKey || e.metaKey) && BLOCKED_WITH_CTRL.includes(e.key.toLowerCase());
      if (ctrl || e.key === "F11" || e.key === "F12") e.preventDefault();
    };

    const blocked = ["contextmenu", "copy", "cut", "paste", "dragstart"];
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullScreen);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("keydown", onKey, true);
    blocked.forEach((name) => document.addEventListener(name, block));
    const again = setInterval(() => void sendAgain(), 5000);
    void sendAgain();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullScreen);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("keydown", onKey, true);
      blocked.forEach((name) => document.removeEventListener(name, block));
      clearInterval(again);
      leave("closed"); // for example the browser's Back button
      clearTimeout(current?.timer);
    };
  }, [finished, opened, send, unsentKey, watch]);

  const enter = useCallback(async () => {
    const ok = await enterFullScreen();
    if (ok) setFull(true);
    return ok;
  }, []);

  const state: GuardState = moved ? "moved" : !opened ? "opening" : !watch ? "ok" : away ? "away" : full ? "ok" : "small";
  return { runner, live, state, leaves, setLeaves, lose, enter };
}
