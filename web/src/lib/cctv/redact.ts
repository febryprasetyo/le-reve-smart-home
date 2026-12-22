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

export function redactFrigateJson(path: string, body: unknown, cameras: string[]): unknown {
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
