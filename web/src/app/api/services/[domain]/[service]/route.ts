import { connection, NextResponse, type NextRequest } from "next/server";
import { getAllowedEntityIds, getDeviceByCompanionId, getDeviceByEntityId } from "@/lib/config-repo";
import { haFetch, isHaConfigured } from "@/lib/ha-server";

// Only these domains and services can be invoked from the dashboard.
const ALLOWED: Record<string, string[]> = {
  light: ["turn_on", "turn_off", "toggle"],
  climate: ["set_temperature", "set_hvac_mode", "set_fan_mode", "turn_on", "turn_off"],
  fan: ["turn_on", "turn_off", "set_percentage"],
  select: ["select_option"],
  switch: ["turn_on", "turn_off", "toggle"],
  script: ["turn_on"],
};

const KIND_BY_DOMAIN: Record<string, string> = { climate: "ac", fan: "purifier" };

export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/services/[domain]/[service]">,
) {
  await connection();

  const { domain, service } = await ctx.params;
  if (!ALLOWED[domain]?.includes(service)) {
    return NextResponse.json({ error: "Layanan tidak diizinkan" }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const entityId = body?.entity_id;
  if (typeof entityId !== "string" || !entityId.startsWith(`${domain}.`)) {
    return NextResponse.json({ error: "Entity tidak dikenal" }, { status: 400 });
  }

  const allowedIds = new Set(getAllowedEntityIds());
  const device = getDeviceByEntityId(entityId);
  const companion = !device && (domain === "switch" || domain === "select") ? getDeviceByCompanionId(entityId) : null;
  if (!allowedIds.has(entityId) || (!device && !companion && domain !== "script")) {
    return NextResponse.json({ error: "Entity tidak terdaftar atau dinonaktifkan" }, { status: 400 });
  }
  if (device && device.kind !== (KIND_BY_DOMAIN[domain] ?? domain)) {
    return NextResponse.json({ error: "Jenis perangkat tidak sesuai domain layanan" }, { status: 400 });
  }

  if (!isHaConfigured()) {
    return NextResponse.json({ error: "Home Assistant belum dikonfigurasi" }, { status: 503 });
  }

  try {
    const res = await haFetch(`/api/services/${domain}/${service}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      return NextResponse.json({ error: `HA mengembalikan status ${res.status}` }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Home Assistant tidak bisa dihubungi" }, { status: 502 });
  }
}
