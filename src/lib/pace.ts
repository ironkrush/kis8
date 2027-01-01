/** Nobody reads a question and four options in less time than this. */
export const QUICK_MS = 4000;
const IN_A_ROW = 2;

/**
 * Counts first answers that came too quickly to have read the question. Changing an answer, or
 * answering a question again that was open before, says nothing about reading.
 */
export function newPace() {
  const spent = new Map<string, number>();
  const judged = new Set<string>();
  let shown: { id: string; at: number } | null = null;
  let quick = 0;
  return {
    show(id: string, at: number) {
      if (shown) spent.set(shown.id, (spent.get(shown.id) ?? 0) + at - shown.at);
      shown = { id, at };
    },
    /** True when the student should be asked to slow down. */
    answer(id: string, at: number): boolean {
      if (!judged.has(id)) {
        judged.add(id);
        const ms = (spent.get(id) ?? 0) + (shown?.id === id ? at - shown.at : 0);
        quick = ms < QUICK_MS ? quick + 1 : 0;
      }
      return quick >= IN_A_ROW;
    },
  };
}
