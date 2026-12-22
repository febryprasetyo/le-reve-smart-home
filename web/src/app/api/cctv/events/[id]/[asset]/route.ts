import { connection, type NextRequest } from "next/server";
import { fail, frigateFailure, rejectForeignEvent } from "@/lib/cctv/upstream";
import { frigateRequest, isValidFrigateAsset, isValidFrigateEventId } from "@/lib/frigate-server";

const FORWARDED_HEADERS = ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"];
const TIMEOUT_MS = 30_000;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; asset: string }> }) {
  await connection();

  const { id, asset } = await ctx.params;
  if (!isValidFrigateEventId(id)) return fail(400, "ID event tidak valid");
  if (!isValidFrigateAsset(asset)) return fail(400, "Jenis aset tidak diizinkan");

  const rejected = await rejectForeignEvent(id);
  if (rejected) return rejected;

  const headers = new Headers({ "Accept-Encoding": "identity" });
  const range = req.headers.get("Range");
  if (range) headers.set("Range", range);

  try {
    // Batas waktu hanya sampai header, jadi unduhan klip panjang tidak terpotong.
    const upstream = await frigateRequest(`/api/events/${encodeURIComponent(id)}/${asset}`, {
      headers,
      signal: req.signal,
      timeoutMs: TIMEOUT_MS,
    });
    if (upstream.status !== 200 && upstream.status !== 206) {
      await upstream.body?.cancel();
      if (upstream.status === 404) return fail(404, "Aset event tidak ditemukan");
      if (upstream.status === 416) return fail(416, "Rentang tidak tersedia");
      return fail(502, "Gagal menghubungi Frigate");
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
    return frigateFailure(err);
  }
}
