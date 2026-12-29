"use client";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import { browserClient } from "@/lib/supabase/browser";

/**
 * Data that keeps itself up to date: at once when a test starts or ends, and every 5 seconds.
 * `merge` joins an answer to what is already shown.
 */
export function useLive<T, Answer = T>(initial: T, url: (current: T) => string, merge: (answer: Answer, current: T) => T) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [offline, setOffline] = useState(false);
  const load = useEffectEvent(async (alive: () => boolean) => {
    try {
      const res = await fetch(url(data), { cache: "no-store" });
      if (res.status === 401) return router.replace("/admin/login");
      if (!res.ok) throw new Error();
      const answer = (await res.json()) as Answer;
      if (!alive()) return;
      setData((current) => merge(answer, current));
      setOffline(false);
    } catch {
      if (alive()) setOffline(true);
    }
  });

  useEffect(() => {
    let stopped = false;
    let busy = false;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      await load(() => !stopped);
      busy = false;
    };
    const client = browserClient();
    const channel = client
      .channel("attempts")
      .on("postgres_changes", { event: "*", schema: "public", table: "attempts" }, () => {
        clearTimeout(soon);
        soon = setTimeout(refresh, 300); // a whole class starting together causes one refresh, not 40
      })
      .subscribe();
    const poll = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearInterval(poll);
      clearTimeout(soon);
      document.removeEventListener("visibilitychange", refresh);
      void client.removeChannel(channel);
    };
  }, []);

  return { data, setData, offline };
}
