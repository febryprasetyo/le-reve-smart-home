import { NextResponse } from "next/server";
import { frigateRequest } from "@/lib/frigate-server";

export function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Aksi ubah ke Frigate. Body dan pesan error upstream tidak diteruskan: bisa memuat detail internal. */
export async function frigateAction(path: string, init: RequestInit): Promise<NextResponse> {
  try {
    const upstream = await frigateRequest(path, init);
    await upstream.body?.cancel();
    if (upstream.status === 404) return fail(404, "Data tidak ditemukan di Frigate");
    if (!upstream.ok) return fail(502, "Gagal menghubungi Frigate");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof Error && err.message === "FRIGATE_DISABLED") {
      return fail(503, "Frigate belum diaktifkan");
    }
    return fail(502, "Gagal menghubungi Frigate");
  }
}
