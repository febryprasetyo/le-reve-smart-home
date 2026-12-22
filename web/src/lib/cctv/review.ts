// Pemetaan item review Frigate. Dipakai di browser, jadi tidak boleh mengimpor modul server.

export type ReviewItem = {
  id: string;
  camera: string;
  severity: "alert" | "detection";
  start: number;
  end: number | null;
  labels: string[];
  zones: string[];
  viewed: boolean;
  thumb: string;
  /** Id event Frigate di dalam item ini; klip dan hapus bekerja per event, bukan per item review. */
  detections?: string[];
};

/** Disiarkan di browser setelah daftar review berubah, supaya badge notifikasi ikut diperbarui. */
export const REVIEW_CHANGED = "cctv-review-changed";

const SAFE_ID = /^[A-Za-z0-9._-]{1,160}$/;
const THUMB_PATH = /^clips\/review\/[A-Za-z0-9._-]+$/;
const MEDIA_ROOT = "/media/frigate/";

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

const isSafeId = (id: string) => SAFE_ID.test(id) && id !== "." && id !== "..";

function thumbUrl(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith(MEDIA_ROOT)) return "";
  const relative = value.slice(MEDIA_ROOT.length);
  return THUMB_PATH.test(relative) ? `/api/cctv/frigate/${relative}` : "";
}

export function mapReview(raw: unknown): ReviewItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const { id, camera, severity, start_time: start, end_time: end } = item;
    if (typeof id !== "string" || !isSafeId(id)) return [];
    if (typeof camera !== "string" || (severity !== "alert" && severity !== "detection")) return [];
    if (typeof start !== "number" || !Number.isFinite(start)) return [];

    const data = (item.data && typeof item.data === "object" ? item.data : {}) as Record<string, unknown>;
    const detections = strings(data.detections).filter(isSafeId);
    const review: ReviewItem = {
      id,
      camera,
      severity,
      start,
      end: typeof end === "number" && Number.isFinite(end) ? end : null,
      labels: strings(data.objects),
      zones: strings(data.zones),
      viewed: item.has_been_reviewed === true,
      thumb: thumbUrl(item.thumb_path),
    };
    if (detections.length > 0) review.detections = detections;
    return [review];
  });
}
