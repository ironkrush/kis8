import { createBrowserClient } from "@supabase/ssr";
import { ADMIN_COOKIE } from "./cookie";

/** Used only on admin pages, for live updates. Students' browsers never talk to the database. */
export const browserClient = () =>
  createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookieOptions: ADMIN_COOKIE },
  );
