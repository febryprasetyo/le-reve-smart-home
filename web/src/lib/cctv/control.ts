import { z } from "zod";

export const TOGGLE_KEYS = ["detect", "recordings", "snapshots", "motion"] as const;
export type ToggleKey = (typeof TOGGLE_KEYS)[number];

/** Saklar yang diterima Frigate langsung; yang di luar TOGGLE_KEYS tidak punya padanan di HA. */
export const FRIGATE_TOGGLE_KEYS = [
  ...TOGGLE_KEYS,
  "enabled",
  "audio",
  "review_alerts",
  "review_detections",
  "ptz_autotracker",
] as const;
export type FrigateToggleKey = (typeof FRIGATE_TOGGLE_KEYS)[number];

export const isHaToggle = (key: FrigateToggleKey): key is ToggleKey => (TOGGLE_KEYS as readonly string[]).includes(key);

export type ControlCmd =
  | { kind: "toggle"; camera: string; key: FrigateToggleKey; on: boolean }
  | { kind: "ptz"; camera: string; action: "move" | "zoom" | "preset" | "stop"; argument?: string };

/** Nama preset PTZ; spasi literal agar baris baru tidak lolos. */
export const PRESET_REGEX = /^[\w -]{1,40}$/;

export function toggleEntity(haPrefix: string, key: ToggleKey): string {
  return `switch.${haPrefix}_${key}`;
}

const camera = z.string();
const commandSchema = z.union([
  z.object({ kind: z.literal("toggle"), camera, key: z.enum(FRIGATE_TOGGLE_KEYS), on: z.boolean() }),
  z.object({ kind: z.literal("ptz"), camera, action: z.literal("move"), argument: z.enum(["up", "down", "left", "right"]) }),
  z.object({ kind: z.literal("ptz"), camera, action: z.literal("zoom"), argument: z.enum(["in", "out"]) }),
  z.object({ kind: z.literal("ptz"), camera, action: z.literal("preset"), argument: z.string().regex(PRESET_REGEX) }),
  z.object({ kind: z.literal("ptz"), camera, action: z.literal("stop"), argument: z.undefined().optional() }),
]);

/** Null bila perintah tidak sah atau kameranya tidak terdaftar. */
export function parseControl(body: unknown, cameraIds: string[]): ControlCmd | null {
  const parsed = commandSchema.safeParse(body);
  if (!parsed.success || !cameraIds.includes(parsed.data.camera)) return null;
  const cmd: ControlCmd = parsed.data;
  if (cmd.kind === "ptz" && cmd.argument === undefined) return { kind: "ptz", camera: cmd.camera, action: cmd.action };
  return cmd;
}

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

export type CameraInfo = { retention: string[]; objects: string[] };

/** Ringkasan satu kamera dari `/api/config` yang sudah disaring proxy. */
export function cameraInfo(config: unknown): CameraInfo {
  const cam = asObject(config);
  const record = asObject(cam.record);
  const entries: [string, unknown][] = [
    ["Rekaman", asObject(record.retain).days],
    ["Rekaman terus-menerus", asObject(record.continuous).days],
    ["Rekaman gerakan", asObject(record.motion).days],
    ["Peringatan", asObject(asObject(record.alerts).retain).days],
    ["Deteksi", asObject(asObject(record.detections).retain).days],
    ["Snapshot", asObject(asObject(cam.snapshots).retain).default],
  ];
  return {
    retention: entries.flatMap(([label, days]) => (typeof days === "number" ? [`${label}: ${days} hari`] : [])),
    objects: asStrings(asObject(cam.objects).track),
  };
}
