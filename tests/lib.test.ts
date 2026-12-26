import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generatePin, isObviousPin } from "../src/lib/pin";
import { questionFileSchema, toQuestionRow } from "../src/lib/question-file";

const sample = () => JSON.parse(readFileSync("supabase/seed/sample-test.json", "utf8"));

describe("PINs", () => {
  it.each(["0000", "1111", "1234", "4321", "1212", "1122"])("treats %s as obvious", (p) => {
    expect(isObviousPin(p)).toBe(true);
  });
  it.each(["4827", "9035", "1357"])("allows %s", (p) => expect(isObviousPin(p)).toBe(false));
  it("always makes 4 digits that are not obvious", () => {
    for (let i = 0; i < 5000; i++) {
      const p = generatePin();
      expect(p).toMatch(/^\d{4}$/);
      expect(isObviousPin(p)).toBe(false);
    }
  });
});

describe("question file", () => {
  it("accepts the sample test and keeps <table> as plain text", () => {
    const file = questionFileSchema.parse(sample());
    expect(file.tests[0].questions).toHaveLength(15);
    const row = toQuestionRow(file.tests[0].questions[1], "t", 2);
    expect(row.options[2]).toEqual({ id: "c", text: "<table>" });
    expect(row.correct_option_id).toBe("c");
  });
  it("rejects a wrong number of options, and an answer that is not an option", () => {
    const a = sample();
    a.tests[0].questions[0].options.pop();
    expect(questionFileSchema.safeParse(a).success).toBe(false);
    const b = sample();
    b.tests[0].questions[2].answer = "C"; // true/false has only A and B
    expect(questionFileSchema.safeParse(b).success).toBe(false);
  });
});
