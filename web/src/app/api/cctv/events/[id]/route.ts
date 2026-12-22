import { connection, type NextRequest } from "next/server";
import { fail, frigateAction, rejectForeignEvent } from "@/lib/cctv/upstream";
import { isValidFrigateEventId } from "@/lib/frigate-server";
import { getAdminCookieValue, verifyAdminToken } from "@/lib/settings-auth";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();

  if (!verifyAdminToken(getAdminCookieValue(req))) {
    return fail(403, "Buka kunci Pengaturan untuk menghapus");
  }
  const { id } = await ctx.params;
  if (!isValidFrigateEventId(id)) return fail(400, "ID event tidak valid");

  const rejected = await rejectForeignEvent(id);
  if (rejected) return rejected;

  return frigateAction(`/api/events/${encodeURIComponent(id)}`, { method: "DELETE" });
}
