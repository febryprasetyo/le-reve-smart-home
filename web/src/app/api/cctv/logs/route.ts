import { connection, NextResponse, type NextRequest } from "next/server";
import { LOG_SERVICES, redactLogLine, type LogService } from "@/lib/cctv/logs";
import { fail, frigateFailure, requireCctvAdmin } from "@/lib/cctv/upstream";
import { frigateRequest } from "@/lib/frigate-server";

const MAX_LINES = 200;
const TIMEOUT_MS = 8000;

export async function GET(req: NextRequest) {
  await connection();
  const denied = requireCctvAdmin(req, "melihat log");
  if (denied) return denied;

  const service = req.nextUrl.searchParams.get("service") ?? "frigate";
  if (!LOG_SERVICES.includes(service as LogService)) return fail(400, "Layanan tidak dikenal");

  try {
    const upstream = await frigateRequest(`/api/logs/${service}?start=-${MAX_LINES}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return fail(502, "Log tidak dapat dibaca dari Frigate");
    }
    const { lines } = (await upstream.json()) as { lines?: unknown };
    const safe = Array.isArray(lines) ? lines.filter((l): l is string => typeof l === "string") : [];
    return NextResponse.json(
      { lines: safe.slice(-MAX_LINES).map(redactLogLine) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return frigateFailure(err);
  }
}
