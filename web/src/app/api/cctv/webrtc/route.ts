import { connection, NextResponse, type NextRequest } from "next/server";
import { isLocalRequest } from "@/lib/auth";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import { getAdminConfig, getFrigateConnectionConfig } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";

const MAX_SDP_BYTES = 16 * 1024;
const SDP_TYPES = new Set(["application/sdp", "text/plain"]);
const TIMEOUT_MS = 10_000;

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Membaca body dengan batas ukuran; null bila melebihi batas. */
async function readLimited(req: NextRequest, max: number): Promise<string | null> {
  if (Number(req.headers.get("Content-Length") ?? 0) > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(req: NextRequest) {
  await connection();

  // Media WebRTC tidak lewat tunnel; jarak jauh memakai HLS.
  if (!isLocalRequest(req.headers)) return fail(403, "WebRTC hanya untuk jaringan lokal");
  if (!getFrigateConnectionConfig()) return fail(404, "Frigate belum diaktifkan");

  const src = req.nextUrl.searchParams.get("src") ?? "";
  if (!camerasFromDevices(getAdminConfig().devices).some((c) => c.frigate === src)) {
    return fail(400, "Kamera tidak dikenal");
  }

  const type = (req.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (!SDP_TYPES.has(type)) return fail(400, "Offer harus berupa SDP");
  const offer = await readLimited(req, MAX_SDP_BYTES);
  if (!offer) return fail(400, "Offer SDP kosong atau terlalu besar");

  try {
    const upstream = await frigateRequest(`/api/go2rtc/webrtc?src=${encodeURIComponent(src)}`, {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: offer,
      // Juga membatasi pembacaan answer.
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      timeoutMs: TIMEOUT_MS,
    });
    if (!upstream.ok) return fail(502, "Gagal menghubungi Frigate");
    return new Response(await upstream.text(), {
      headers: { "Content-Type": "application/sdp", "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    if (err instanceof Error && err.message === "FRIGATE_DISABLED") {
      return fail(404, "Frigate belum diaktifkan");
    }
    // Pesan tetap: error fetch bisa memuat alamat internal.
    return fail(502, "Gagal menghubungi Frigate");
  }
}
