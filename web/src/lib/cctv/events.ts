// Pemetaan objek terlacak Frigate (`/api/events`). Dipakai juga di browser: jangan impor modul server.

export const EVENTS_PAGE_SIZE = 48;

export type TrackedEvent = {
  id: string;
  camera: string;
  label: string;
  /** Nama wajah, plat nomor, atau sub-label lain bila dikenali Frigate. */
  subLabel: string | null;
  zones: string[];
  start: number;
  end: number | null;
  score: number | null;
  description: string | null;
  favorite: boolean;
  hasClip: boolean;
  hasSnapshot: boolean;
};

type Json = Record<string, unknown>;

const SAFE_ID = /^[A-Za-z0-9._-]{1,160}$/;
const obj = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Hanya objek milik `cameras`; bentuk yang tidak dikenal dilewati. */
export function mapEvents(raw: unknown, cameras: string[]): TrackedEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry: unknown) => {
    const item = obj(entry);
    const data = obj(item.data);
    const { id, camera, label } = item;
    const start = num(item.start_time);
    if (typeof id !== "string" || !SAFE_ID.test(id) || id === "." || id === "..") return [];
    if (typeof camera !== "string" || !cameras.includes(camera) || typeof label !== "string" || start === null) return [];
    const sub = Array.isArray(item.sub_label) ? item.sub_label[0] : item.sub_label;
    return [
      {
        id,
        camera,
        label,
        subLabel: text(sub) ?? text(data.recognized_license_plate),
        zones: Array.isArray(item.zones) ? item.zones.filter((z): z is string => typeof z === "string") : [],
        start,
        end: num(item.end_time),
        score: num(data.top_score) ?? num(item.top_score) ?? num(data.score),
        description: text(data.description),
        favorite: item.retain_indefinitely === true,
        hasClip: item.has_clip === true,
        hasSnapshot: item.has_snapshot === true,
      },
    ];
  });
}
