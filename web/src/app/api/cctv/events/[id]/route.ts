import { connection, type NextRequest } from "next/server";
import { fail, frigateAction, rejectForeignEvent, requireCctvAdmin } from "@/lib/cctv/upstream";
import { isValidFrigateEventId } from "@/lib/frigate-server";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();

  const denied = requireCctvAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!isValidFrigateEventId(id)) return fail(400, "ID event tidak valid");

  const rejected = await rejectForeignEvent(id);
  if (rejected) return rejected;

  return frigateAction(`/api/events/${encodeURIComponent(id)}`, { method: "DELETE" });
}
