import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { EXPORT_NAME_MAX, validateExportRange } from "@/lib/cctv/export";
import { fail, fetchExports, frigateAction, isRegisteredCamera, rejectNonJson } from "@/lib/cctv/upstream";

const bodySchema = z.object({
  camera: z.string(),
  start: z.number().int().positive(),
  end: z.number().int().positive(),
  name: z.string().trim().min(1).max(EXPORT_NAME_MAX).optional(),
});

export async function POST(req: NextRequest) {
  await connection();

  const wrongType = rejectNonJson(req);
  if (wrongType) return wrongType;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Data ekspor tidak valid");
  const { camera, start, end, name } = parsed.data;
  if (!isRegisteredCamera(camera)) return fail(404, "Kamera tidak terdaftar");

  const list = await fetchExports();
  if (!Array.isArray(list)) return list;
  const running = list.filter((item) => item.in_progress).length;
  const range = validateExportRange({ start, end, now: Math.floor(Date.now() / 1000), running });
  if (!range.ok) return fail(400, range.error);

  return frigateAction(
    `/api/export/${encodeURIComponent(camera)}/start/${start}/end/${end}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playback: "realtime", name }),
    },
    "Frigate menolak ekspor. Pastikan ada rekaman pada rentang waktu itu.",
  );
}
