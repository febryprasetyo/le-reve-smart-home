import type { DeviceItem } from "./config-schema";

/** Entity pendamping purifier, disimpan di `meta` perangkat. Semuanya opsional. */
export const PURIFIER_COMPANIONS = [
  { key: "airQualityEntity", label: "Kualitas udara", domain: "sensor", suffix: /^air_quality$/ },
  { key: "filterEntity", label: "Kondisi filter", domain: "sensor", suffix: /^filter_utilization$/ },
  { key: "timerEntity", label: "Timer", domain: "select", suffix: /^countdown$/ },
  { key: "uvEntity", label: "Lampu UV", domain: "switch", suffix: /^uv_sterilization$/ },
  { key: "childLockEntity", label: "Kunci anak", domain: "switch", suffix: /^child_lock(_\d+)?$/ },
] as const;

export type PurifierCompanionKey = (typeof PURIFIER_COMPANIONS)[number]["key"];
export type PurifierMeta = Partial<Record<PurifierCompanionKey, string>>;

export function readPurifierMeta(meta: Record<string, unknown>): PurifierMeta {
  const out: PurifierMeta = {};
  for (const { key, domain } of PURIFIER_COMPANIONS) {
    const value = meta[key];
    if (typeof value === "string" && value.trim().startsWith(`${domain}.`)) out[key] = value.trim();
  }
  return out;
}

/** Purifier pertama yang aktif, dan apakah kartunya mengisi tempat kartu Daya Listrik di Beranda (bawaan: ya). */
export function homePurifier(devices: DeviceItem[]): { device: DeviceItem; replacesPower: boolean } | null {
  const device = devices.find((d) => d.kind === "purifier" && d.enabled);
  return device ? { device, replacesPower: device.meta.replacePowerCard !== false } : null;
}

export function companionEntityIds(device: Pick<DeviceItem, "kind" | "meta">): string[] {
  return device.kind === "purifier" ? Object.values(readPurifierMeta(device.meta)) : [];
}

/** Tebak entity pendamping dari awalan nama yang sama, mis. fan.x dan sensor.x_air_quality. */
export function detectPurifierMeta(fanEntityId: string, entityIds: string[]): PurifierMeta {
  const objectId = fanEntityId.split(".")[1];
  const out: PurifierMeta = {};
  if (!objectId) return out;
  for (const { key, domain, suffix } of PURIFIER_COMPANIONS) {
    const prefix = `${domain}.${objectId}_`;
    const match = entityIds.find((id) => id.startsWith(prefix) && suffix.test(id.slice(prefix.length)));
    if (match) out[key] = match;
  }
  return out;
}

export type PurifierMode = { label: string; percentage: number };

const FIVE_MODES = ["Sleep", "Low", "Medium", "High", "Auto"];
const THREE_MODES = ["Low", "Medium", "High"];

/**
 * HA hanya mengirim kecepatan dalam persen. Purifier 5 tingkat (langkah 20%) memakai urutan
 * 1 Sleep, 2 Low, 3 Medium, 4 High, 5 Auto.
 */
export function purifierModes(step: number | undefined): PurifierMode[] {
  const speeds = step && step > 0 ? Math.round(100 / step) : 3;
  const count = speeds >= 2 && speeds <= 6 ? speeds : 3;
  const names = count === 5 ? FIVE_MODES : count === 3 ? THREE_MODES : null;
  return Array.from({ length: count }, (_, i) => ({
    label: names?.[i] ?? String(i + 1),
    percentage: Math.round(((i + 1) * 100) / count),
  }));
}

export function activeMode(modes: PurifierMode[], percentage: number | null | undefined): PurifierMode | null {
  if (!percentage || percentage <= 0) return null;
  return modes.reduce((best, m) =>
    Math.abs(m.percentage - percentage) < Math.abs(best.percentage - percentage) ? m : best,
  );
}

const AIR_LEVELS = {
  good: { label: "Baik", text: "text-emerald-700", dot: "bg-emerald-600" },
  medium: { label: "Sedang", text: "text-amber-700", dot: "bg-amber-500" },
  severe: { label: "Buruk", text: "text-red-700", dot: "bg-red-600" },
} as const;

export function airLevel(state: string | undefined) {
  return state && state in AIR_LEVELS ? AIR_LEVELS[state as keyof typeof AIR_LEVELS] : null;
}

/** "cancel" → "Mati", "2h" → "2 jam"; pilihan lain ditampilkan apa adanya. */
export function timerLabel(option: string): string {
  if (option === "cancel" || option === "off") return "Mati";
  const hours = /^(\d+)h$/.exec(option);
  return hours ? `${hours[1]} jam` : option;
}
