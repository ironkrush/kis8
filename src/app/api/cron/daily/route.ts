import { createHash, timingSafeEqual } from "node:crypto";
import { json } from "@/lib/api";
import { env } from "@/lib/env";
import { rpc } from "@/lib/supabase/service";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Runs once a day. Finishes abandoned tests, and keeps the free database from being paused. */
export async function GET(request: Request) {
  const given = digest(request.headers.get("authorization") ?? "");
  if (!timingSafeEqual(given, digest(`Bearer ${env().CRON_SECRET}`))) return json({ error: "Not allowed" }, 401);
  return json({ finished: await rpc<number>("finalise_expired") });
}
