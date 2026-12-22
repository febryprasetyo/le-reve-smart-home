import { connection, NextResponse } from "next/server";
import { ENTITIES } from "@/lib/entities";
import { haConfigured, haFetch } from "@/lib/ha-server";

// Proxy snapshot kamera supaya token HA tidak perlu ada di browser.
export async function GET(_req: Request, ctx: RouteContext<"/api/camera/[entity]">) {
  await connection();
  const { entity } = await ctx.params;
  if (!ENTITIES.cameras.some((c) => c.id === entity)) {
    return NextResponse.json({ error: "Kamera tidak dikenal" }, { status: 404 });
  }
  if (!haConfigured) return NextResponse.json({ error: "Mode demo" }, { status: 404 });

  try {
    const res = await haFetch(`/api/camera_proxy/${entity}`);
    if (!res.ok || !res.body) return NextResponse.json({ error: `HA ${res.status}` }, { status: 502 });
    return new Response(res.body, {
      headers: {
        "Content-Type": res.headers.get("Content-Type") ?? "image/jpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Kamera tidak bisa dihubungi" }, { status: 502 });
  }
}
