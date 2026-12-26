import "server-only";
import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  STUDENT_SESSION_SECRET: z.string().min(43), // 32 random bytes as base64url
  CRON_SECRET: z.string().min(32),
  PIN_ENCRYPTION_KEY: z.string().regex(/^[\w-]{43}$/), // exactly 32 random bytes as base64url
});

let cached: z.infer<typeof schema> | undefined;

/** Server settings. Names what is missing, never prints a value. */
export function env() {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const names = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Missing or invalid environment variables: ${names}`);
  }
  return (cached = result.data);
}
