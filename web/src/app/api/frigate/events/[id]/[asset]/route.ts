import { connection, NextResponse, type NextRequest } from "next/server";
import {
  fetchFrigateAsset,
  isValidFrigateAsset,
  isValidFrigateEventId,
} from "@/lib/frigate-server";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/frigate/events/[id]/[asset]">,
) {
  await connection();

  const { id, asset } = await ctx.params;
  if (!isValidFrigateEventId(id)) {
    return NextResponse.json({ error: "ID event tidak valid" }, { status: 400 });
  }
  if (!isValidFrigateAsset(asset)) {
    return NextResponse.json({ error: "Jenis aset tidak diizinkan" }, { status: 400 });
  }

  try {
    const rangeHeader = asset === "clip.mp4" ? request.headers.get("range") : null;
    const res = await fetchFrigateAsset(id, asset, rangeHeader, request.signal);

    if (res.status === 404) {
      return NextResponse.json({ error: "Aset event tidak ditemukan" }, { status: 404 });
    }
    if (!res.ok && res.status !== 206 && res.status !== 416) {
      return NextResponse.json(
        { error: `Frigate mengembalikan status HTTP ${res.status}` },
        { status: 502 },
      );
    }

    const outHeaders = new Headers();
    const defaultType = asset === "clip.mp4" ? "video/mp4" : "image/jpeg";
    outHeaders.set("Content-Type", res.headers.get("Content-Type") ?? defaultType);

    const contentLength = res.headers.get("Content-Length");
    if (contentLength) outHeaders.set("Content-Length", contentLength);

    const contentRange = res.headers.get("Content-Range");
    if (contentRange) outHeaders.set("Content-Range", contentRange);

    const acceptRanges = res.headers.get("Accept-Ranges");
    if (acceptRanges) outHeaders.set("Accept-Ranges", acceptRanges);
    else if (asset === "clip.mp4") outHeaders.set("Accept-Ranges", "bytes");

    outHeaders.set(
      "Cache-Control",
      asset === "clip.mp4" ? "private, max-age=60" : "private, max-age=300",
    );

    return new Response(res.body, {
      status: res.status,
      headers: outHeaders,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "";
    if (rawMsg === "FRIGATE_DISABLED") {
      return NextResponse.json({ error: "Frigate belum diaktifkan" }, { status: 404 });
    }
    return NextResponse.json({ error: "Gagal mengambil aset event Frigate" }, { status: 502 });
  }
}
