import { connection, NextResponse, type NextRequest } from "next/server";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import { parseControl, toggleEntity } from "@/lib/cctv/control";
import { fail, rejectNonJson } from "@/lib/cctv/upstream";
import { getAdminConfig } from "@/lib/config-repo";
import { haFetch, isHaConfigured } from "@/lib/ha-server";

export async function POST(req: NextRequest) {
  await connection();

  const wrongType = rejectNonJson(req);
  if (wrongType) return wrongType;

  const cameras = camerasFromDevices(getAdminConfig().devices);
  const cmd = parseControl(
    await req.json().catch(() => null),
    cameras.map((c) => c.id),
  );
  const camera = cmd && cameras.find((c) => c.id === cmd.camera);
  if (!cmd || !camera) return fail(400, "Perintah tidak valid");
  if (!isHaConfigured()) return fail(503, "Home Assistant belum dikonfigurasi");

  // Entity selalu diturunkan dari kamera terdaftar, tidak pernah dari browser.
  const [service, data] =
    cmd.kind === "toggle"
      ? [`switch/turn_${cmd.on ? "on" : "off"}`, { entity_id: toggleEntity(camera.haPrefix, cmd.key) }]
      : ["frigate/ptz", { entity_id: camera.entityId, action: cmd.action, argument: cmd.argument }];

  try {
    const res = await haFetch(`/api/services/${service}`, { method: "POST", body: JSON.stringify(data) });
    await res.body?.cancel();
    if (!res.ok) return fail(502, "Perintah ditolak Home Assistant");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Pesan tetap: error fetch bisa memuat alamat internal.
    return fail(502, "Home Assistant tidak bisa dihubungi");
  }
}
