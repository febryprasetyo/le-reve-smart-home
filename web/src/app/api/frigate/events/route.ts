import { connection, NextResponse, type NextRequest } from "next/server";
import { fetchFrigateEvents } from "@/lib/frigate-server";
import { sanitizeErrorMessage } from "@/lib/ha-server";

export async function GET(request: NextRequest) {
  await connection();

  const camera = request.nextUrl.searchParams.get("camera") ?? undefined;
  const label = request.nextUrl.searchParams.get("label") ?? undefined;
  const rawLimit = request.nextUrl.searchParams.get("limit");
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 20;
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 50) : 20;

  try {
    const events = await fetchFrigateEvents({ camera, label, limit });
    return NextResponse.json(
      { events },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "";
    if (rawMsg === "FRIGATE_DISABLED") {
      return NextResponse.json(
        { error: "Frigate belum diaktifkan", events: [] },
        { status: 404 },
      );
    }
    if (rawMsg === "INVALID_CAMERA") {
      return NextResponse.json(
        { error: "Nama kamera tidak valid", events: [] },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Gagal memuat event Frigate"), events: [] },
      { status: 502 },
    );
  }
}
