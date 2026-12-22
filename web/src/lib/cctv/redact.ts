import { PRESET_REGEX } from "./control";

// Respons JSON Frigate bisa memuat kredensial (URL RTSP, ONVIF, MQTT) dan kamera tak terdaftar.
// Saring sebelum dikirim ke browser.

const CONFIG_CAMERA_KEYS = ["name", "enabled", "detect", "record", "snapshots", "audio", "objects"];

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, v]) => key !== "cmdline" && !(typeof v === "string" && v.includes("://")))
      .map(([key, v]) => [key, scrub(v)]),
  );
}

function pickCameras(value: unknown, cameras: string[]): Json {
  if (!isObject(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([name]) => cameras.includes(name)));
}

const REDACTED_PATHS = new Set(["api/config", "api/stats", "api/exports"]);
const PTZ_INFO = /^api\/[^/]+\/ptz\/info$/;

/** Jalur yang responsnya tidak boleh diteruskan tanpa disaring. */
export function isRedactedFrigatePath(path: string): boolean {
  return REDACTED_PATHS.has(path) || PTZ_INFO.test(path);
}

export function redactFrigateJson(path: string, body: unknown, cameras: string[]): unknown {
  if (PTZ_INFO.test(path)) {
    const presets = isObject(body) && Array.isArray(body.presets) ? body.presets : [];
    return { presets: presets.filter((p) => typeof p === "string" && PRESET_REGEX.test(p)) };
  }
  if (path === "api/config") {
    const all = pickCameras(isObject(body) ? body.cameras : null, cameras);
    return {
      cameras: Object.fromEntries(
        Object.entries(all).map(([name, cam]) => [
          name,
          scrub(
            Object.fromEntries(
              Object.entries(isObject(cam) ? cam : {}).filter(([k]) => CONFIG_CAMERA_KEYS.includes(k)),
            ),
          ),
        ]),
      ),
    };
  }
  // Bentuk tak terduga tidak pernah diteruskan mentah.
  if (path === "api/stats") {
    return isObject(body) ? scrub({ ...body, cameras: pickCameras(body.cameras, cameras) }) : {};
  }
  if (path === "api/exports") {
    if (!Array.isArray(body)) return [];
    return scrub(body.filter((item) => isObject(item) && cameras.includes(String(item.camera))));
  }
  return body;
}
