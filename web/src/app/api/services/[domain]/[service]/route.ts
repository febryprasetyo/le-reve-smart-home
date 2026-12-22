import { NextResponse, type NextRequest } from "next/server";
import { allEntityIds } from "@/lib/entities";
import { haConfigured, haFetch } from "@/lib/ha-server";

// Hanya layanan ini yang boleh dipanggil dari dashboard.
const ALLOWED: Record<string, string[]> = {
  light: ["turn_on", "turn_off", "toggle"],
  climate: ["set_temperature", "set_hvac_mode", "set_fan_mode", "turn_on", "turn_off"],
  script: ["turn_on"],
};

export async function POST(req: NextRequest, ctx: RouteContext<"/api/services/[domain]/[service]">) {
  const { domain, service } = await ctx.params;
  if (!ALLOWED[domain]?.includes(service)) {
    return NextResponse.json({ error: "Layanan tidak diizinkan" }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const entityId = body?.entity_id;
  if (typeof entityId !== "string" || !allEntityIds().includes(entityId) || !entityId.startsWith(`${domain}.`)) {
    return NextResponse.json({ error: "Entity tidak dikenal" }, { status: 400 });
  }

  if (!haConfigured) return NextResponse.json({ ok: true, mode: "demo" });

  try {
    const res = await haFetch(`/api/services/${domain}/${service}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    if (!res.ok) return NextResponse.json({ error: `HA ${res.status}` }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Home Assistant tidak bisa dihubungi" }, { status: 502 });
  }
}
