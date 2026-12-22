import { connection, NextResponse, type NextRequest } from "next/server";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import { getAdminConfig } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";

const SESSION_FILES = new Set(["hls/playlist.m3u8", "hls/segment.m4s", "hls/init.mp4"]);
const SESSION_ID = /^[A-Za-z0-9]{1,32}$/;
const SEGMENT_NUMBER = /^\d{1,12}$/;
const TIMEOUT_MS = 30_000;

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Jalur go2rtc untuk permintaan HLS; null bila tidak diizinkan. */
function upstreamPath(path: string, params: URLSearchParams): string | null {
  if (path === "stream.m3u8") {
    const src = params.get("src");
    const known = camerasFromDevices(getAdminConfig().devices).some((c) => c.frigate && c.frigate === src);
    return known ? `/api/go2rtc/api/stream.m3u8?src=${src}&mp4` : null;
  }
  if (!SESSION_FILES.has(path)) return null;
  const id = params.get("id") ?? "";
  if (!SESSION_ID.test(id)) return null;
  // go2rtc menomori segmen dengan `n` pada playlist-nya.
  const n = params.get("n") ?? "";
  return `/api/go2rtc/api/${path}?id=${id}${SEGMENT_NUMBER.test(n) ? `&n=${n}` : ""}`;
}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/cctv/hls/[...path]">) {
  await connection();

  const { path: segments } = await ctx.params;
  const target = upstreamPath(segments.join("/"), req.nextUrl.searchParams);
  if (!target) return fail(404, "Tidak diizinkan");

  try {
    const upstream = await frigateRequest(target, {
      headers: { "Accept-Encoding": "identity" },
      signal: req.signal,
      timeoutMs: TIMEOUT_MS,
    });
    if (upstream.status === 401 || upstream.status === 403) return fail(502, "Gagal menghubungi Frigate");
    if (!upstream.ok) return fail(upstream.status, `Frigate mengembalikan status ${upstream.status}`);

    const headers = new Headers({ "Cache-Control": "no-store" });
    const type = upstream.headers.get("Content-Type");
    if (type) headers.set("Content-Type", type);
    return new Response(upstream.body, { headers });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    if (err instanceof Error && err.message === "FRIGATE_DISABLED") {
      return fail(404, "Frigate belum diaktifkan");
    }
    // Pesan tetap: error fetch bisa memuat alamat internal.
    return fail(502, "Gagal menghubungi Frigate");
  }
}
