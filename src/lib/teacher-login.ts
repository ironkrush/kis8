import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { authClient } from "@/lib/admin";
import { env } from "@/lib/env";
import { seal, unseal } from "@/lib/seal";
import { must, rpc, serviceClient } from "@/lib/supabase/service";
import { inFours, matchStep, newBackupCode, tidyPassword } from "@/lib/totp";

const DEVICE = "kizbo_teacher_device";
const key = () => env().PIN_ENCRYPTION_KEY;
const appSeal = (userId: string) => `teacher-app:${userId}`;

export async function appSince(userId?: string): Promise<string | null> {
  let query = serviceClient().from("teacher_app").select("added_at").limit(1);
  if (userId) query = query.eq("user_id", userId);
  return must(await query)[0]?.added_at ?? null;
}

async function emailOf(userId: string) {
  const { data, error } = await serviceClient().auth.admin.getUserById(userId);
  if (error || !data.user.email) throw new Error("The teacher's account could not be read");
  return data.user.email;
}

/** Counts one try for this computer. Returns a message when it has to wait. */
export async function tooMany(): Promise<string | null> {
  const known = unseal((await cookies()).get(DEVICE)?.value ?? "", DEVICE, key());
  const wait = await rpc<number>("teacher_try", { p_device: known ?? "new" });
  if (wait === 0) return null;
  const minutes = Math.ceil(wait / 60);
  return `Too many wrong tries. Wait ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

/** After a correct login: forgets the wrong tries, and remembers this computer. */
export async function loggedIn() {
  must(await serviceClient().from("teacher_tries").delete().neq("device", "").select("device"));
  const store = await cookies();
  const known = unseal(store.get(DEVICE)?.value ?? "", DEVICE, key());
  store.set(DEVICE, seal(known ?? randomUUID(), DEVICE, key()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/admin",
    maxAge: 60 * 60 * 24 * 180,
  });
}

/** The teacher whose app shows this code now. Each code works once. */
export async function whoHasCode(code: string, only?: string): Promise<string | null> {
  const db = serviceClient();
  for (const app of must(await db.from("teacher_app").select("user_id, secret_cipher"))) {
    if (only && app.user_id !== only) continue;
    const secret = unseal(app.secret_cipher, appSeal(app.user_id), key());
    const step = secret && matchStep(Buffer.from(secret, "base64url"), code);
    if (!step) continue;
    const used = db.from("teacher_app").update({ last_step: step }).eq("user_id", app.user_id).lt("last_step", step);
    if (must(await used.select("user_id")).length) return app.user_id;
  }
  return null;
}

/** Logs in without a password, after the code was checked. No email is sent. */
export async function openSession(userId: string) {
  const { data, error } = await serviceClient().auth.admin.generateLink({ type: "magiclink", email: await emailOf(userId) });
  if (error) throw new Error("The login could not be made");
  const opened = await (await authClient()).auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (opened.error) throw new Error("The login could not be opened");
}

/** Logs in with the backup code, or with the password while no app is connected. */
export async function openWithPassword(typed: string): Promise<"ok" | "wrong" | "busy"> {
  const client = await authClient();
  for (const { user_id } of must(await serviceClient().from("admins").select("user_id"))) {
    const { error } = await client.auth.signInWithPassword({ email: await emailOf(user_id), password: tidyPassword(typed) });
    if (!error) return "ok";
    if (error.status === 429) return "busy";
  }
  return "wrong";
}

export async function isPasswordOf(userId: string, typed: string) {
  const client = createClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email: await emailOf(userId), password: tidyPassword(typed) });
  if (!error) await client.auth.signOut({ scope: "local" });
  return !error;
}

/**
 * Connects the app and replaces the password by a new backup code, which is returned once and kept nowhere.
 * Every other computer is logged out.
 */
export async function connectApp(userId: string, secret: Buffer, step: number): Promise<string> {
  const db = serviceClient();
  const secret_cipher = seal(secret.toString("base64url"), appSeal(userId), key());
  const row = { user_id: userId, secret_cipher, last_step: step, added_at: new Date().toISOString() };
  must(await db.from("teacher_app").upsert(row).select("user_id"));
  const password = newBackupCode();
  const changed = await db.auth.admin.updateUserById(userId, { password });
  if (changed.error) throw new Error("The backup code could not be saved");
  // The new password ends every session, also this one. The log-out below makes sure of the others.
  const client = await authClient();
  const again = await client.auth.signInWithPassword({ email: await emailOf(userId), password });
  if (again.error) throw new Error("The login could not be opened again");
  const others = await client.auth.signOut({ scope: "others" });
  if (others.error) throw new Error("The other computers could not be logged out");
  return inFours(password);
}
