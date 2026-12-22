import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { fail, frigateAction } from "@/lib/cctv/upstream";
import { isValidFrigateEventId } from "@/lib/frigate-server";

const bodySchema = z.object({
  ids: z.array(z.string().refine(isValidFrigateEventId)).min(1).max(100),
});

export async function POST(req: NextRequest) {
  await connection();

  // Wajib JSON: menutup POST lintas situs tanpa preflight (text/plain atau form).
  const type = (req.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return fail(415, "Content-Type harus application/json");

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Daftar id tidak valid");

  return frigateAction("/api/reviews/viewed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: parsed.data.ids }),
  });
}
