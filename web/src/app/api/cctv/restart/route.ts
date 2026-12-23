import { connection, type NextRequest } from "next/server";
import { frigateAction, rejectNonJson, requireCctvAdmin } from "@/lib/cctv/upstream";

export async function POST(req: NextRequest) {
  await connection();
  const denied = rejectNonJson(req) ?? requireCctvAdmin(req, "memulai ulang Frigate");
  return denied ?? frigateAction("/api/restart", { method: "POST" });
}
