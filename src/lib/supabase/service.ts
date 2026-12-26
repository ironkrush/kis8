import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Full database access that skips row level security.
 * Call it only after checking who the student or admin is.
 */
export function serviceClient() {
  return createClient(env().NEXT_PUBLIC_SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Reply<T> = { data: T; error: { code?: string; message: string } | null };

/** Returns the data, or throws an error that carries only the database's error code. */
export function must<T>({ data, error }: Reply<T>): NonNullable<T> {
  if (error) throw new Error(`Database error ${error.code ?? "unknown"}`);
  return data as NonNullable<T>;
}

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await serviceClient().rpc(name, args);
  if (error) throw new Error(`Database error ${error.code ?? "unknown"} in ${name}`);
  return data as T;
}
