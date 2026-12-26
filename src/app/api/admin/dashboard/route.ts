import { z } from "zod";
import { asSection, getAdmin } from "@/lib/admin";
import { json } from "@/lib/api";
import { rpc } from "@/lib/supabase/service";

const uuid = z.uuid().nullable().catch(null);

export async function GET(request: Request) {
  if (!(await getAdmin())) return json({ error: "Not allowed" }, 401);
  const q = new URL(request.url).searchParams;
  await rpc("finalise_expired");
  return json(
    await rpc("admin_dashboard", {
      p_section: asSection(q.get("section")),
      p_chapter: uuid.parse(q.get("chapter")),
      p_test: uuid.parse(q.get("test")),
    }),
  );
}
