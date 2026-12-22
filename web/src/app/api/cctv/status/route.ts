import { connection, NextResponse, type NextRequest } from "next/server";
import { isLocalRequest } from "@/lib/auth";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import { resolveMode } from "@/lib/cctv/mode";
import type { CctvStatus } from "@/lib/cctv/types";
import { getAdminConfig, getFrigateConnectionConfig } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";
import { isHaConfigured } from "@/lib/ha-server";

const PROBE_TIMEOUT_MS = 3000;

type FrigateCameraConfig = { onvif?: { host?: string }; audio?: { enabled?: boolean } };
type FrigateConfigBody = { cameras?: Record<string, FrigateCameraConfig> };
type FrigateStatsBody = { cameras?: Record<string, { camera_fps?: number }> };

async function readVersion(): Promise<string | null> {
  try {
    const res = await frigateRequest("/api/version", { timeoutMs: PROBE_TIMEOUT_MS });
    if (!res.ok) return null;
    return (await res.text()).trim().replace(/^"|"$/g, "");
  } catch {
    return null;
  }
}

/** null bila gagal: status tetap dikirim dengan nilai default. */
async function readJson<T>(path: string): Promise<T | null> {
  try {
    const res = await frigateRequest(path, { timeoutMs: PROBE_TIMEOUT_MS });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  await connection();

  const frigateConfigured = getFrigateConnectionConfig() !== null;
  const version = frigateConfigured ? await readVersion() : null;
  const mode = resolveMode({
    frigateConfigured,
    frigateReachable: version !== null,
    haConfigured: isHaConfigured(),
  });

  const [config, stats] =
    mode === "frigate"
      ? await Promise.all([
          readJson<FrigateConfigBody>("/api/config"),
          readJson<FrigateStatsBody>("/api/stats"),
        ])
      : [null, null];

  const body: CctvStatus = {
    mode,
    remote: !isLocalRequest(request.headers),
    version,
    cameras: camerasFromDevices(getAdminConfig().devices).map((cam) => {
      const settings = cam.frigate ? config?.cameras?.[cam.frigate] : undefined;
      return {
        ...cam,
        ptz: Boolean(settings?.onvif?.host),
        audio: Boolean(settings?.audio?.enabled),
        online:
          cam.frigate && stats?.cameras
            ? (stats.cameras[cam.frigate]?.camera_fps ?? 0) > 0
            : true,
      };
    }),
  };

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
