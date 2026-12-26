import { z } from "zod";

export const answersSchema = z
  .array(z.object({ question_id: z.uuid(), option_id: z.string().min(1).max(5) }))
  .max(100)
  .refine((a) => new Set(a.map((x) => x.question_id)).size === a.length);
