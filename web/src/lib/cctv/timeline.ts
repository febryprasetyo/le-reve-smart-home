// Logika murni timeline playback. Dipakai di browser, jadi tidak boleh mengimpor modul server.
// Semua waktu dalam detik epoch; tanggal dan jam tampilan selalu WIB (+07:00).

export type Segment = { start: number; end: number };

const WIB_OFFSET_SEC = 7 * 3600;
const DEFAULT_RETENTION_DAYS = 7;
export const STEP_SEC = 10;
// "Sebelumnya" harus melewati event yang sedang diputar, bukan mengulangnya.
const EVENT_REPLAY_SEC = 5;

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const field = (value: unknown, key: string): unknown =>
  value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;

const wibIso = (seconds: number) => new Date((Math.floor(seconds) + WIB_OFFSET_SEC) * 1000).toISOString();

/** "YYYY-MM-DD" di WIB. */
export const wibDate = (seconds: number) => wibIso(seconds).slice(0, 10);
/** "HH:mm:ss" di WIB. */
export const wibTime = (seconds: number) => wibIso(seconds).slice(11, 19);

/** Tanggal dan jam lengkap untuk ditampilkan, selalu WIB apa pun zona waktu browser. */
export const wibDateTime = (seconds: number) =>
  `${new Date(seconds * 1000).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Jakarta" })} WIB`;

/** `time` berbentuk "HH:mm" atau "HH:mm:ss"; null bila tidak sah. */
export function wibToEpoch(date: string, time: string): number | null {
  const full = time.length === 5 ? `${time}:00` : time;
  const ms = Date.parse(`${date}T${full}+07:00`);
  return Number.isNaN(ms) ? null : ms / 1000;
}

export function dayRangeWib(date: string): Segment {
  const start = Date.parse(`${date}T00:00:00+07:00`) / 1000;
  return { start, end: start + 86_400 };
}

export function mergeSegments(segs: Segment[], gapSec = 5): Segment[] {
  const merged: Segment[] = [];
  for (const seg of [...segs].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && seg.start - last.end <= gapSec) last.end = Math.max(last.end, seg.end);
    else merged.push({ ...seg });
  }
  return merged;
}

export function parseRecordings(raw: unknown): Segment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((entry) => {
      const start = field(entry, "start_time");
      const end = field(entry, "end_time");
      return isFiniteNumber(start) && isFiniteNumber(end) && end > start ? [{ start, end }] : [];
    })
    .sort((a, b) => a.start - b.start);
}

export function positionToTime(x: number, width: number, range: Segment): number {
  const ratio = width > 0 ? Math.min(Math.max(x / width, 0), 1) : 0;
  return range.start + ratio * (range.end - range.start);
}

export function vodUrl(camera: string, start: number, end: number): string {
  return `/api/cctv/frigate/vod/${encodeURIComponent(camera)}/start/${Math.floor(start)}/end/${Math.ceil(end)}/index.m3u8`;
}

/**
 * Detik media pada VOD yang dimulai di `from`. Frigate menyambung rekaman tanpa celah,
 * jadi selisih jam dinding tidak sama dengan posisi video. `segs` harus terurut.
 */
export function mediaOffset(segs: Segment[], from: number, time: number): number {
  return segs.reduce((sum, s) => sum + Math.max(0, Math.min(s.end, time) - Math.max(s.start, from)), 0);
}

/**
 * Kebalikan `mediaOffset`. `recording`: jam ini masih direkam saat diputar, jadi video bisa
 * melewati ujung segmen yang diketahui; waktunya diteruskan lurus, paling jauh sampai akhir jam.
 */
export function wallTime(segs: Segment[], from: number, offset: number, recording = false): number {
  let left = offset;
  let last: number | null = null;
  for (const s of segs) {
    const start = Math.max(s.start, from);
    if (s.end <= start) continue;
    if (left < s.end - start) return start + left;
    left -= s.end - start;
    last = s.end;
  }
  if (last === null) return from + offset;
  return recording ? Math.min(last + left, from + 3600) : last;
}

/** Waktu terdekat yang ada rekamannya searah lompatan; null bila tidak ada lagi. */
export function snapToRecording(segs: Segment[], time: number, direction: 1 | -1): number | null {
  if (segs.some((s) => time >= s.start && time < s.end)) return time;
  if (direction > 0) return segs.find((s) => s.start > time)?.start ?? null;
  const previous = segs.findLast((s) => s.end <= time);
  return previous ? Math.max(previous.start, previous.end - STEP_SEC) : null;
}

export function adjacentEvent(starts: number[], current: number, direction: 1 | -1): number | null {
  const sorted = [...starts].sort((a, b) => a - b);
  const found =
    direction > 0
      ? sorted.find((s) => s > current + 0.5)
      : sorted.findLast((s) => s < current - EVENT_REPLAY_SEC);
  return found ?? null;
}

/**
 * Waktu putar untuk "Event sebelumnya". Event yang mulai di celah ditempel mundur, karena
 * menempel maju bisa melewati posisi sekarang sehingga tidak pernah bisa mundur.
 */
export function previousEventTarget(starts: number[], current: number, blocks: Segment[]): number | null {
  const start = adjacentEvent(starts, current, -1);
  // Tanpa rekaman sebelum event ini, event yang lebih awal juga tidak punya.
  return start === null ? null : snapToRecording(blocks, start, -1);
}

/** Intensitas gerakan 0..1 per ember waktu, relatif terhadap puncak hari itu. */
export function motionLevels(raw: unknown, range: Segment, buckets: number): number[] {
  const levels = new Array<number>(buckets).fill(0);
  if (!Array.isArray(raw)) return levels;
  const size = (range.end - range.start) / buckets;
  for (const entry of raw) {
    const time = field(entry, "start_time");
    const motion = field(entry, "motion");
    if (!isFiniteNumber(time) || !isFiniteNumber(motion)) continue;
    const i = Math.floor((time - range.start) / size);
    if (i >= 0 && i < buckets) levels[i] = Math.max(levels[i], motion);
  }
  const peak = Math.max(...levels);
  return peak > 0 ? levels.map((v) => v / peak) : levels;
}

/** `record.retain.days` (Frigate <= 0.15) atau `record.continuous.days` (0.16+). */
export function retentionDays(config: unknown, camera: string): number {
  const record = field(field(field(config, "cameras"), camera), "record");
  for (const key of ["retain", "continuous"]) {
    const days = field(field(record, key), "days");
    if (isFiniteNumber(days) && days > 0) return Math.ceil(days);
  }
  return DEFAULT_RETENTION_DAYS;
}
