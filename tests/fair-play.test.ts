import { describe, expect, it } from "vitest";
import { type PlayAttempt, sameWrongAnswers, tooFast } from "../src/lib/fair-play";

const questions = Array.from({ length: 15 }, (_, i) => ({
  id: `q${i}`, position: i + 1, prompt: "?", correct: "a", options: ["a", "b", "c", "d"].map((id) => ({ id, text: id })),
}));
const attempt = (roll_no: number, picks: string, seconds = 600): PlayAttempt => ({
  id: String(roll_no), student_id: "s", name: "N", section: "A", roll_no, attempt_no: 1, status: "submitted", end_reason: null,
  score: 0, total: 15, seconds, leaves: [], answers: Object.fromEntries([...picks].map((o, i) => [`q${i}`, o])),
});
/** A steady random number, so a failing test can be repeated. */
const random = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pupil = (next: () => number, right: number, popular: number) =>
  Array.from({ length: 15 }, () => (next() < right ? "a" : next() < popular ? "b" : "cd"[Math.floor(next() * 2)])).join("");
const rolls = (pairs: ReturnType<typeof sameWrongAnswers>) => pairs.map((p) => `${p.a.roll_no}-${p.b.roll_no}`);

describe("same wrong answers", () => {
  it("finds two neighbours who share unusual wrong answers", () => {
    const next = random(7);
    const attempts = Array.from({ length: 38 }, (_, i) => attempt(i + 1, pupil(next, 0.6, 0.5)));
    attempts[9] = attempt(10, "aaaaaaaacdcdcda");
    attempts[10] = attempt(11, "aaaaaaaacdcdcda");
    expect(rolls(sameWrongAnswers({ questions, attempts }))).toContain("10-11");
  });
  it("ignores the same answers far apart in roll order, in another section, or right", () => {
    const copy = "aaaaaaaacdcdcda";
    expect(sameWrongAnswers({ questions, attempts: [attempt(1, copy), attempt(20, copy)] })).toEqual([]);
    expect(sameWrongAnswers({ questions, attempts: [attempt(1, copy), { ...attempt(2, copy), section: "B" }] })).toEqual([]);
    expect(sameWrongAnswers({ questions, attempts: [attempt(1, "a".repeat(15)), attempt(2, "a".repeat(15))] })).toEqual([]);
  });
  it("ignores a wrong option that the whole class fell for", () => {
    const attempts = Array.from({ length: 30 }, (_, i) => attempt(i + 1, "aaaaaaaaabbbbbb"));
    expect(sameWrongAnswers({ questions, attempts })).toEqual([]);
  });
  it("rarely accuses students who worked alone", () => {
    const next = random(3);
    let flagged = 0;
    for (let c = 0; c < 200; c++)
      flagged += sameWrongAnswers({ questions, attempts: Array.from({ length: 38 }, (_, i) => attempt(i + 1, pupil(next, 0.6, 0.5))) }).length;
    expect(flagged / 200).toBeLessThan(1);
  });
});

it("finds tests that were answered too fast", () => {
  expect(tooFast([attempt(1, "a".repeat(15), 40), attempt(2, "a".repeat(15), 200), attempt(3, "aa", 5)]).map((a) => a.roll_no)).toEqual([1]);
});
