import { getAdmin } from "@/lib/admin";
import { json } from "@/lib/api";
import { rpc } from "@/lib/supabase/service";

export async function GET(request: Request) {
  if (!(await getAdmin())) return json({ error: "Not allowed" }, 401);
  await rpc("finalise_expired");
  const mark = new URL(request.url).searchParams.get("mark")?.slice(0, 40) ?? null;
  return json(await rpc("admin_activity", { p_mark: mark }));
}
