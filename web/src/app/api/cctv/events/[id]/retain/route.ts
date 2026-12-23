import { connection, type NextRequest } from "next/server";
import { fail, frigateAction, rejectForeignEvent, rejectNonJson, requireCctvAdmin } from "@/lib/cctv/upstream";
import { isValidFrigateEventId } from "@/lib/frigate-server";

/** Favorit disimpan Frigate tanpa batas waktu; melepasnya membuat klip kembali ikut retensi. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();

  const denied = rejectNonJson(req) ?? requireCctvAdmin(req, "mengubah favorit");
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!isValidFrigateEventId(id)) return fail(400, "ID event tidak valid");
  const body = (await req.json().catch(() => null)) as { favorite?: unknown } | null;
  if (typeof body?.favorite !== "boolean") return fail(400, "Permintaan tidak valid");

  const rejected = await rejectForeignEvent(id);
  if (rejected) return rejected;
  return frigateAction(`/api/events/${encodeURIComponent(id)}/retain`, { method: body.favorite ? "POST" : "DELETE" });
}
