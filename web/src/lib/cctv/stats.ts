// Logika murni tab Sistem. Hanya angka dan nama yang diambil; cmdline, pid, dan URL tidak pernah dipetakan.

const RECORDINGS_MOUNT = "/media/frigate/recordings";

export type SystemStats = {
  version: string | null;
  uptimeSec: number;
  detectors: { name: string; inferenceMs: number }[];
  cameras: { name: string; cameraFps: number; detectFps: number; skippedFps?: number; online: boolean }[];
  storage: { usedMb: number; totalMb: number } | null;
};

type Json = Record<string, unknown>;

const obj = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export function mapStats(raw: unknown, version: string | null): SystemStats {
  const root = obj(raw);
  const service = obj(root.service);
  // Frigate lama menaruh kamera langsung di root; camera_fps membedakannya dari bagian lain.
  const cameras = root.cameras
    ? Object.entries(obj(root.cameras))
    : Object.entries(root).filter(([, v]) => typeof obj(v).camera_fps === "number");
  const disk = obj(obj(service.storage)[RECORDINGS_MOUNT]);
  const totalMb = num(disk.total);

  return {
    version: typeof service.version === "string" && service.version ? service.version : version,
    uptimeSec: num(service.uptime),
    detectors: Object.entries(obj(root.detectors)).map(([name, d]) => ({
      name,
      inferenceMs: num(obj(d).inference_speed),
    })),
    cameras: cameras.map(([name, value]) => {
      const cam = obj(value);
      const cameraFps = num(cam.camera_fps);
      return {
        name,
        cameraFps,
        detectFps: num(cam.detection_fps),
        skippedFps: typeof cam.skipped_fps === "number" ? num(cam.skipped_fps) : undefined,
        online: cameraFps > 0,
      };
    }),
    storage: totalMb > 0 ? { usedMb: num(disk.used), totalMb } : null,
  };
}

/** Dua satuan terbesar saja, mis. "3 hari 4 jam". */
export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts = (days ? [[days, "hari"], [hours, "jam"]] : [[hours, "jam"], [minutes, "menit"]])
    .filter(([n]) => n)
    .map(([n, unit]) => `${n} ${unit}`);
  return parts.join(" ") || "kurang dari 1 menit";
}
