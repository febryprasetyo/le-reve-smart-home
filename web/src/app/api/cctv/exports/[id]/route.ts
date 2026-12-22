import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { EXPORT_NAME_MAX, isValidExportId } from "@/lib/cctv/export";
import { fail, frigateAction, rejectForeignExport, rejectNonJson } from "@/lib/cctv/upstream";
import { getAdminCookieValue, verifyAdminToken } from "@/lib/settings-auth";

const bodySchema = z.object({ name: z.string().trim().min(1).max(EXPORT_NAME_MAX) });
const INVALID_ID = "ID ekspor tidak valid";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();

  const wrongType = rejectNonJson(req);
  if (wrongType) return wrongType;

  const { id } = await ctx.params;
  if (!isValidExportId(id)) return fail(400, INVALID_ID);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Nama harus 1–64 karakter");

  const rejected = await rejectForeignExport(id);
  if (rejected) return rejected;

  return frigateAction(`/api/export/${id}/rename`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: parsed.data.name }),
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();

  if (!verifyAdminToken(getAdminCookieValue(req))) {
    return fail(403, "Buka kunci Pengaturan untuk menghapus");
  }
  const { id } = await ctx.params;
  if (!isValidExportId(id)) return fail(400, INVALID_ID);

  const rejected = await rejectForeignExport(id);
  if (rejected) return rejected;

  return frigateAction(`/api/export/${id}`, { method: "DELETE" });
}
