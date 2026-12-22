import { NextResponse } from "next/server";
import { getAdminConfig } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";
import { camerasFromDevices } from "./cameras";

const TIMEOUT_MS = 8000;
const NOT_FOUND = "Data tidak ditemukan di Frigate";

export function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(err: unknown) {
  if (err instanceof Error && err.message === "FRIGATE_DISABLED") {
    return fail(503, "Frigate belum diaktifkan");
  }
  return fail(502, "Gagal menghubungi Frigate");
}

/** Null bila event milik kamera terdaftar dan aktif; selain itu respons penolakan. */
export async function rejectForeignEvent(id: string): Promise<NextResponse | null> {
  try {
    // Signal juga membatasi pembacaan body.
    const upstream = await frigateRequest(`/api/events/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return upstream.status === 404 ? fail(404, NOT_FOUND) : fail(502, "Gagal menghubungi Frigate");
    }
    const event = (await upstream.json()) as { camera?: unknown } | null;
    const known = camerasFromDevices(getAdminConfig().devices).some(
      (c) => c.frigate !== null && c.frigate === event?.camera,
    );
    return known ? null : fail(404, NOT_FOUND);
  } catch (err) {
    return failure(err);
  }
}

/** Aksi ubah ke Frigate. Body dan pesan error upstream tidak diteruskan: bisa memuat detail internal. */
export async function frigateAction(path: string, init: RequestInit): Promise<NextResponse> {
  try {
    const upstream = await frigateRequest(path, init);
    await upstream.body?.cancel();
    if (upstream.status === 404) return fail(404, NOT_FOUND);
    if (!upstream.ok) return fail(502, "Gagal menghubungi Frigate");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failure(err);
  }
}
