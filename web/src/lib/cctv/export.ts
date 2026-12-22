// Logika murni tab Ekspor. Dipakai di browser dan server, jadi tidak boleh mengimpor modul server.

export const EXPORT_MAX_SEC = 3600;
export const EXPORT_MAX_RUNNING = 2;
export const EXPORT_NAME_MAX = 64;

export type ExportItem = {
  id: string;
  camera: string;
  name: string;
  /** Detik epoch; null bila Frigate tidak memberikannya. */
  date: number | null;
  inProgress: boolean;
  /** Nama berkas MP4 yang bisa diminta lewat proxy. */
  file: string | null;
};

export const isValidExportId = (id: string) => /^[\w-]{1,80}$/.test(id);

export function validateExportRange(o: {
  start: number;
  end: number;
  now: number;
  running: number;
}): { ok: true } | { ok: false; error: string } {
  const error =
    o.start >= o.end
      ? "Waktu mulai harus sebelum waktu selesai."
      : o.end - o.start > EXPORT_MAX_SEC
        ? "Rentang ekspor maksimal 60 menit."
        : o.end > o.now
          ? "Waktu selesai tidak boleh di masa depan."
          : o.running >= EXPORT_MAX_RUNNING
            ? "Tunggu ekspor yang sedang berjalan selesai."
            : null;
  return error ? { ok: false, error } : { ok: true };
}

function exportFile(videoPath: unknown, camera: string): string | null {
  if (typeof videoPath !== "string") return null;
  const file = videoPath.slice(videoPath.lastIndexOf("/") + 1);
  return /^[A-Za-z0-9._-]+\.mp4$/.test(file) && file.startsWith(`${camera}_`) ? file : null;
}

export function mapExports(raw: unknown): ExportItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((entry: unknown) => {
      if (!entry || typeof entry !== "object") return [];
      const item = entry as Record<string, unknown>;
      const { id, camera, name, date } = item;
      if (typeof id !== "string" || !isValidExportId(id) || typeof camera !== "string") return [];
      return [
        {
          id,
          camera,
          name: typeof name === "string" && name ? name : id,
          date: typeof date === "number" && Number.isFinite(date) ? date : null,
          inProgress: Boolean(item.in_progress),
          file: exportFile(item.video_path, camera),
        },
      ];
    })
    .sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
}
