// Daftar putih jalur Frigate yang boleh diteruskan proxy /api/cctv/frigate.

// Tanpa "%", "/" dan "\" supaya segmen ter-encode tidak bisa menyelundupkan jalur lain.
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;
const EXPORT_FILE = /\.(mp4|jpg|webp)$/;
const INTEGER = /^\d+$/;

const FIXED_PATHS = new Set([
  "api/review",
  "api/review/summary",
  "api/review/activity/motion",
  "api/exports",
  "api/stats",
  "api/config",
  "api/version",
]);

export function isAllowedFrigatePath(segments: string[], cameras: string[]): boolean {
  if (!segments.every((s) => SAFE_SEGMENT.test(s) && s !== "." && s !== "..")) return false;
  if (FIXED_PATHS.has(segments.join("/"))) return true;

  const [a, b, c, d, e, f, g] = segments;
  const n = segments.length;

  if (a === "api") {
    if (!cameras.includes(b)) return false;
    if (n === 3) return c === "latest.jpg" || c === "recordings";
    return n === 4 && ((c === "recordings" && d === "summary") || (c === "ptz" && d === "info"));
  }
  // Nama berkas diawali nama kamera; untuk thumbnail, "-" tidak sah di nama kamera.
  if (a === "exports") {
    return n === 2 && EXPORT_FILE.test(b) && cameras.some((cam) => b.startsWith(`${cam}_`));
  }
  if (a === "clips") {
    return n === 3 && b === "review" && cameras.some((cam) => c.startsWith(`thumb-${cam}-`));
  }
  if (a === "vod") {
    return (
      n === 7 &&
      cameras.includes(b) &&
      c === "start" &&
      INTEGER.test(d) &&
      e === "end" &&
      INTEGER.test(f) &&
      Boolean(g)
    );
  }
  return false;
}

/**
 * Endpoint review mencakup semua kamera Frigate; paksa parameter `cameras` ke kamera terdaftar.
 * Mengembalikan null bila tidak ada kamera yang boleh diminta.
 */
export function scopeFrigateQuery(
  segments: string[],
  search: string,
  cameras: string[],
): string | null {
  if (segments[0] !== "api" || segments[1] !== "review") return search;

  const params = new URLSearchParams(search);
  const requested = params.get("cameras");
  const scoped =
    requested && requested !== "all"
      ? requested.split(",").filter((cam) => cameras.includes(cam))
      : cameras;
  if (scoped.length === 0) return null;
  params.set("cameras", scoped.join(","));
  return `?${params.toString()}`;
}
