import { connection, NextResponse, type NextRequest } from "next/server";
import { getDeviceByEntityId } from "@/lib/config-repo";
import type { CameraSource, CameraStreamMode } from "@/lib/config-schema";
import { resolveCameraStream } from "@/lib/frigate-server";

// Proxy camera snapshot and MJPEG stream so HA/Frigate credentials never reach the browser.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/camera/[entity]">) {
  await connection();

  const { entity } = await ctx.params;
  const device = getDeviceByEntityId(entity);
  if (!device || device.kind !== "camera") {
    return NextResponse.json({ error: "Kamera tidak dikenal" }, { status: 404 });
  }

  const rawMode = req.nextUrl.searchParams.get("mode");
  const mode: CameraStreamMode = rawMode === "mjpeg" ? "mjpeg" : "snapshot";

  const rawSource = req.nextUrl.searchParams.get("source");
  const source: CameraSource | undefined =
    rawSource === "auto" || rawSource === "ha" || rawSource === "frigate"
      ? rawSource
      : undefined;

  try {
    const { response, actualSource, fallback } = await resolveCameraStream({
      device,
      mode,
      source,
      signal: req.signal,
    });

    if (!response.ok || !response.body) {
      return NextResponse.json(
        { error: `Upstream kamera mengembalikan status ${response.status}` },
        { status: 502 },
      );
    }

    const defaultContentType =
      mode === "mjpeg" ? "multipart/x-mixed-replace; boundary=frame" : "image/jpeg";

    return new Response(response.body, {
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? defaultContentType,
        "Cache-Control": "no-store",
        "X-Camera-Source": actualSource,
        "X-Camera-Fallback": fallback ? "true" : "false",
      },
    });
  } catch (err) {
    if (req.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("belum dikonfigurasi")) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    return NextResponse.json({ error: "Kamera tidak bisa dihubungi" }, { status: 502 });
  }
}
