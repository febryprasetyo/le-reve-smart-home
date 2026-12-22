import { connection, NextResponse, type NextRequest } from "next/server";
import { isAllowedFrigatePath, scopeFrigateQuery } from "@/lib/cctv/allowlist";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import { redactFrigateJson } from "@/lib/cctv/redact";
import { getAdminConfig } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";

const FORWARDED_HEADERS = ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"];
const REDACTED_PATHS = new Set(["api/config", "api/stats", "api/exports"]);
const TIMEOUT_MS = 30_000;

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/cctv/frigate/[...path]">) {
  await connection();

  const { path: segments } = await ctx.params;
  const cameras = camerasFromDevices(getAdminConfig().devices).flatMap((c) =>
    c.frigate ? [c.frigate] : [],
  );
  if (!isAllowedFrigatePath(segments, cameras)) return fail(404, "Tidak diizinkan");

  const path = segments.join("/");
  const query = scopeFrigateQuery(segments, req.nextUrl.search, cameras);
  if (query === null) return fail(404, "Tidak diizinkan");

  const headers = new Headers({ "Accept-Encoding": "identity" });
  const range = req.headers.get("Range");
  if (range) headers.set("Range", range);

  // JSON yang disaring dibaca utuh di server, jadi pembacaan body-nya ikut dibatasi.
  const signal = REDACTED_PATHS.has(path)
    ? AbortSignal.any([req.signal, AbortSignal.timeout(TIMEOUT_MS)])
    : req.signal;

  try {
    const upstream = await frigateRequest(`/${path}${query}`, {
      headers,
      signal,
      timeoutMs: TIMEOUT_MS,
    });
    // Body error dari Frigate tidak diteruskan: bisa memuat detail internal.
    // 401/403 dari Frigate bukan soal sesi pengguna dasbor.
    if (upstream.status === 401 || upstream.status === 403) return fail(502, "Gagal menghubungi Frigate");
    if (!upstream.ok) return fail(upstream.status, `Frigate mengembalikan status ${upstream.status}`);

    if (REDACTED_PATHS.has(path)) {
      const body = redactFrigateJson(path, await upstream.json(), cameras);
      return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
    }

    const out = new Headers({ "Cache-Control": "no-store" });
    for (const name of FORWARDED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) out.set(name, value);
    }
    // fetch sudah membuka kompresi, sehingga panjang aslinya tidak lagi cocok.
    if (upstream.headers.has("Content-Encoding")) out.delete("Content-Length");

    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    if (err instanceof Error && err.message === "FRIGATE_DISABLED") {
      return fail(404, "Frigate belum diaktifkan");
    }
    // Pesan tetap: error fetch bisa memuat alamat internal.
    return fail(502, "Gagal menghubungi Frigate");
  }
}
