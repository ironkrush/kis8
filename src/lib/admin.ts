import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/lib/env";
import { ADMIN_COOKIE } from "@/lib/supabase/cookie";
import { must, serviceClient } from "@/lib/supabase/service";

export async function authClient() {
  const store = await cookies();
  return createServerClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: ADMIN_COOKIE,
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Pages cannot set cookies. src/proxy.ts has already refreshed them.
        }
      },
    },
  });
}

export async function isAdmin(userId: string) {
  const row = must(await serviceClient().from("admins").select("user_id").eq("user_id", userId).maybeSingle());
  return Boolean(row);
}

/** The signed-in teacher, or null. Being signed in is not enough: the id must be in the admins table. */
export const getAdmin = cache(async () => {
  const { data } = await (await authClient()).auth.getUser();
  return data.user && (await isAdmin(data.user.id)) ? { id: data.user.id } : null;
});

/** Call at the top of every admin page and action. */
export async function requireAdmin() {
  return (await getAdmin()) ?? redirect("/admin/login");
}

export type ChapterWithTests = {
  id: string;
  number: number;
  title: string;
  tests: { id: string; number: number; title: string; level: string; status: "draft" | "published" }[];
};

export async function listChapters(): Promise<ChapterWithTests[]> {
  return must(
    await serviceClient()
      .from("chapters")
      .select("id, number, title, tests (id, number, title, level, status)")
      .order("number")
      .order("number", { referencedTable: "tests" }),
  );
}

export const SECTIONS = ["A", "B", "C"] as const;
export const asSection = (v: unknown) => (SECTIONS as readonly unknown[]).includes(v) ? (v as string) : null;

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
