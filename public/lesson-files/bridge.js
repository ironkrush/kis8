// Runs inside every lesson, before the lesson's own scripts.
// It opens the lesson where the student stopped, and tells the Kizbo page around it about each new step.
(() => {
  const start = window.__kizbo ?? { spot: null, seen: [], state: {} };
  const seen = new Set(start.seen);
  const state = { ...start.state };
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];

  // A sandboxed page has no localStorage, so the lesson gets one that is kept with the student's progress.
  const store = new Map(Object.entries(state.store ?? {}));
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => store.get(String(key)) ?? null,
      setItem(key, value) {
        store.set(String(key), String(value));
        later();
      },
      removeItem(key) {
        store.delete(String(key));
        later();
      },
      clear() {
        store.clear();
        later();
      },
      key: (i) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    },
  });

  let lesson = null;
  let timer;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(send, 600);
  };
  function send() {
    if (!lesson) return;
    const { spot, label } = lesson.now();
    seen.add(spot);
    const message = {
      kizbo: "place",
      place: {
        spot,
        label: label.replace(/\s+/g, " ").trim().slice(0, 200),
        seen: [...seen].filter((step) => lesson.steps.has(step)),
        total: lesson.steps.size,
        state: { ...lesson.extra?.(), store: Object.fromEntries(store) },
      },
    };
    parent.postMessage(message, location.origin);
  }

  // The page around the lesson asks when it is ready, in case the lesson was faster.
  addEventListener("message", (e) => {
    if (e.source === parent && e.data?.kizbo === "ask") send();
  });

  /** Lessons with a map of topics, where each topic has steps. */
  function topics() {
    const parts = all(".ep");
    const steps = new Set(parts.flatMap((p, i) => (all(".tab", p).length ? all(".tab", p) : [p]).map((_, k) => `${i}.${k}`)));
    const items = all("#map li");
    const buttons = (i) => all(".steps button", parts[i]);
    const at = () => {
      const i = Math.max(0, parts.findIndex((p) => p.classList.contains("on")));
      return [i, Math.max(0, all(".tab", parts[i]).findIndex((t) => t.classList.contains("on")))];
    };
    if (seen.size) {
      if (state.stars > 0) window.LX?.addStar?.(state.stars);
      for (const i of state.finished ?? []) items[i]?.classList.add("done");
      const bar = document.querySelector("#map .progress i");
      if (bar && parts.length > 1) bar.style.width = `${(100 * all("#map li.done").length) / (parts.length - 1)}%`;
      for (const step of seen) {
        const [i, k] = step.split(".").map(Number);
        if (parts[i]) buttons(i)[k]?.classList.add("seen");
      }
      if (steps.has(start.spot)) {
        const [i, k] = start.spot.split(".").map(Number);
        items[i]?.querySelector("button")?.click();
        if (k) buttons(i)[k]?.click();
      }
    }
    // On a phone the topics and steps are rows that slide: keep the current one in sight.
    const show = () => {
      const [i, k] = at();
      for (const el of [items[i], buttons(i)[k]]) {
        const row = el?.parentElement;
        if (row && row.scrollWidth > row.clientWidth)
          row.scrollLeft += el.getBoundingClientRect().left - row.getBoundingClientRect().left - 40;
      }
    };
    show();
    const watch = new MutationObserver(() => {
      show();
      later();
    });
    for (const el of [...parts, ...all(".ep .tab"), ...items]) watch.observe(el, { attributeFilter: ["class"] });
    const stars = document.getElementById("starCount");
    if (stars) watch.observe(stars, { childList: true, characterData: true, subtree: true });
    return {
      steps,
      now() {
        const [i, k] = at();
        const step = buttons(i)[k];
        const name = step ? [...step.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("") : "";
        return { spot: `${i}.${k}`, label: parts[i].dataset.title + (name.trim() ? `, ${name.trim()}` : "") };
      },
      extra: () => ({
        stars: Number(stars?.textContent) || 0,
        finished: items.flatMap((li, i) => (li.classList.contains("done") ? [i] : [])),
      }),
    };
  }

  /**
   * Holds the place in a lesson that scrolls. While a page loads it may have no size yet, and when its size
   * changes, the same scroll distance is a different place. So go to the student's part again each time,
   * until they touch the page, and after that when a phone is turned.
   */
  function follow(target, at, go) {
    let place = Number(start.spot) || 0;
    let touched = false;
    let width = innerWidth;
    const back = () => place && go(place);
    back();
    new ResizeObserver(() => touched || back()).observe(document.body);
    for (const type of ["pointerdown", "touchstart", "wheel", "keydown"])
      addEventListener(type, () => (touched = true), { capture: true, passive: true });
    addEventListener("resize", () => {
      // The keyboard of a phone changes only the height: leave the page alone then.
      if (!touched || innerWidth !== width) back();
      width = innerWidth;
    });
    target.addEventListener(
      "scroll",
      () => {
        place = at();
        later();
      },
      { passive: true },
    );
    return () => place;
  }

  /** The Python lesson: slides side by side. */
  function slides() {
    const deck = document.getElementById("deck");
    const parts = all(".slide", deck);
    const last = (i) => Math.min(parts.length - 1, Math.max(0, i));
    const place = follow(
      deck,
      () => last(Math.round(deck.scrollLeft / Math.max(1, deck.clientWidth))),
      (i) => window.__app?.go(last(i), false),
    );
    return {
      steps: new Set(parts.map((_, i) => String(i))),
      now: () => ({ spot: String(place()), label: `Slide ${place() + 1}, ${parts[place()].dataset.title ?? ""}` }),
    };
  }

  /** Notes: one long page with headings. A part counts once it has been in the middle of the screen. */
  function notes() {
    const parts = all("section").filter((s) => s.querySelector("h2"));
    const last = (i) => Math.min(parts.length - 1, Math.max(0, i));
    const place = follow(
      window,
      () => {
        const bottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
        if (bottom && scrollY > 0) return parts.length - 1;
        return last(parts.findLastIndex((p) => p.getBoundingClientRect().top <= innerHeight / 2));
      },
      (i) => parts[last(i)].scrollIntoView({ behavior: "instant" }),
    );
    return {
      steps: new Set(parts.map((_, i) => String(i))),
      now: () => ({ spot: String(last(place())), label: parts[last(place())].querySelector("h2").textContent }),
    };
  }

  document.addEventListener("DOMContentLoaded", () =>
    // After the lesson's own start-up.
    setTimeout(() => {
      lesson = document.querySelector(".ep") ? topics() : document.getElementById("deck") ? slides() : notes();
      send();
    }),
  );
})();
