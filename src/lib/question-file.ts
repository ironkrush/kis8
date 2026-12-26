import { z } from "zod";

export const OPTION_IDS = ["a", "b", "c", "d"] as const;

const question = z
  .object({
    type: z.enum(["mcq", "true_false", "assertion_reason", "fill_choice", "code_output"]),
    prompt: z.string().trim().min(1),
    code: z.string().nullable(),
    options: z.array(z.string().trim().min(1)),
    answer: z.enum(["A", "B", "C", "D"]),
    explanation: z.string(),
    source_page: z.number().int().positive().nullable(),
  })
  .superRefine((q, ctx) => {
    const expected = q.type === "true_false" ? 2 : 4;
    if (q.options.length !== expected)
      ctx.addIssue({ code: "custom", path: ["options"], message: `Needs exactly ${expected} options` });
    if ("ABCD".indexOf(q.answer) >= q.options.length)
      ctx.addIssue({ code: "custom", path: ["answer"], message: "Answer does not match an option" });
    if (new Set(q.options).size !== q.options.length)
      ctx.addIssue({ code: "custom", path: ["options"], message: "Two options are the same" });
  });

export const questionFileSchema = z.object({
  chapter: z.object({ number: z.number().int().min(1).max(99), title: z.string().trim().min(1) }),
  tests: z
    .array(
      z.object({
        number: z.number().int().min(1).max(10),
        title: z.string().trim().min(1),
        level: z.enum(["easy", "medium", "hard", "mixed"]),
        duration_minutes: z.number().int().min(1).max(60),
        questions: z.array(question).min(1),
      }),
    )
    .min(1)
    .refine((t) => new Set(t.map((x) => x.number)).size === t.length, "Two tests have the same number"),
});

export type QuestionFile = z.infer<typeof questionFileSchema>;

/** Turns one question from the file into a row for the questions table. */
export function toQuestionRow(
  q: QuestionFile["tests"][number]["questions"][number],
  testId: string,
  position: number,
) {
  return {
    test_id: testId,
    position,
    type: q.type,
    prompt: q.prompt,
    code: q.code,
    options: q.options.map((text, i) => ({ id: OPTION_IDS[i], text })),
    correct_option_id: q.answer.toLowerCase(),
    explanation: q.explanation,
    source_page: q.source_page,
  };
}
