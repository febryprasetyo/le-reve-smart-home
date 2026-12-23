// Saklar dan keadaan kamera langsung dari Frigate. Dipakai juga di browser: jangan impor modul server.
import type { ControlCmd, FrigateToggleKey } from "./control";

export const FRIGATE_TOGGLES: { key: FrigateToggleKey; label: string; hint: string; state: string }[] = [
  { key: "enabled", label: "Kamera aktif", hint: "Mematikannya menghentikan stream, deteksi, dan rekaman", state: "enabled" },
  { key: "detect", label: "Deteksi objek", hint: "Mengenali orang, kendaraan, dan objek lain", state: "detect" },
  { key: "recordings", label: "Rekaman", hint: "Menyimpan video ke penyimpanan Frigate", state: "record" },
  { key: "snapshots", label: "Snapshot", hint: "Menyimpan gambar tiap objek terdeteksi", state: "snapshots" },
  { key: "review_alerts", label: "Peringatan", hint: "Membuat item peringatan di tab Review", state: "alerts" },
  { key: "review_detections", label: "Catatan deteksi", hint: "Membuat item deteksi di tab Review", state: "detections" },
  { key: "audio", label: "Deteksi suara", hint: "Mengenali suara seperti teriakan atau gonggongan", state: "audio" },
  { key: "ptz_autotracker", label: "Ikuti objek otomatis", hint: "Kamera PTZ bergerak mengikuti objek", state: "autotracking" },
];

export type CameraState = {
  toggles: Partial<Record<FrigateToggleKey, boolean>>;
  motion: boolean;
  objects: string[];
};

type Json = Record<string, unknown>;
const obj = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

/** Payload topik `camera_activity`, hanya untuk kamera terdaftar. */
export function mapCameraActivity(raw: unknown, cameras: string[]): Record<string, CameraState> {
  const all = obj(raw);
  return Object.fromEntries(
    cameras.flatMap((name) => {
      if (!Object.hasOwn(all, name)) return [];
      const cam = obj(all[name]);
      const config = obj(cam.config);
      const toggles: CameraState["toggles"] = {};
      for (const { key, state } of FRIGATE_TOGGLES) {
        const value = config[state];
        if (typeof value === "boolean") toggles[key] = value;
      }
      const objects = Array.isArray(cam.objects) ? cam.objects : [];
      return [
        [
          name,
          {
            toggles,
            motion: cam.motion === true,
            objects: [...new Set(objects.map((o) => obj(o).label).filter((l): l is string => typeof l === "string"))],
          },
        ],
      ];
    }),
  );
}

/** Topik dan isi pesan WebSocket Frigate; `confirm` adalah topik balasan bila perintah diterima. */
export function frigateCommand(cmd: ControlCmd, camera: string): { topic: string; payload: string; confirm?: string } {
  if (cmd.kind === "toggle") {
    return {
      topic: `${camera}/${cmd.key}/set`,
      payload: cmd.on ? "ON" : "OFF",
      confirm: `${camera}/${cmd.key}/state`,
    };
  }
  const payload =
    cmd.action === "stop"
      ? "STOP"
      : cmd.action === "preset"
        ? `preset_${cmd.argument}`
        : `${cmd.action}_${cmd.argument}`.toUpperCase();
  return { topic: `${camera}/ptz`, payload };
}
