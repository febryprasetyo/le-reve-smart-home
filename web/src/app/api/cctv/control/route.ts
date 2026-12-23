import { connection, NextResponse, type NextRequest } from "next/server";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import { isHaToggle, parseControl, toggleEntity } from "@/lib/cctv/control";
import { FrigateUnreachable, sendFrigateCommand } from "@/lib/cctv/frigate-ws";
import { fail, rejectNonJson, requireCctvAdmin } from "@/lib/cctv/upstream";
import { getAdminConfig, getFrigateConnectionConfig } from "@/lib/config-repo";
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
  // Mematikan kamera juga menghentikan rekamannya, jadi tidak boleh dari sembarang perangkat.
  if (cmd.kind === "toggle" && cmd.key === "enabled") {
    const denied = requireCctvAdmin(req, "menyalakan atau mematikan kamera");
    if (denied) return denied;
  }

  if (camera.frigate && getFrigateConnectionConfig()) {
    try {
      const accepted = await sendFrigateCommand(cmd, camera.frigate);
      if (!accepted) return fail(409, "Tidak dikonfirmasi Frigate. Fitur ini mungkin dimatikan di konfigurasi Frigate");
      return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      const canUseHa = isHaConfigured() && (cmd.kind === "ptz" || isHaToggle(cmd.key));
      if (!(err instanceof FrigateUnreachable) || !canUseHa) return fail(502, "Gagal menghubungi Frigate");
      // Frigate tidak terjangkau dari sini: coba lewat Home Assistant.
    }
  }

  if (cmd.kind === "toggle" && !isHaToggle(cmd.key)) return fail(409, "Hanya tersedia lewat koneksi langsung ke Frigate");
  if (!isHaConfigured()) return fail(503, "Home Assistant belum dikonfigurasi");

  // Entity selalu diturunkan dari kamera terdaftar, tidak pernah dari browser.
  const [service, data] =
    cmd.kind === "toggle" && isHaToggle(cmd.key)
      ? [`switch/turn_${cmd.on ? "on" : "off"}`, { entity_id: toggleEntity(camera.haPrefix, cmd.key) }]
      : ["frigate/ptz", { entity_id: camera.entityId, ...(cmd.kind === "ptz" && { action: cmd.action, argument: cmd.argument }) }];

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
