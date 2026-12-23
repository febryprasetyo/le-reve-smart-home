import { getAdminConfig, getFrigateConnectionConfig } from "./config-repo";
import type {
  CameraMeta,
  CameraSource,
  CameraStreamMode,
  DeviceItem,
  FrigateEvent,
} from "./config-schema";
import { haFetch, sanitizeErrorMessage } from "./ha-server";
import { validateUpstreamUrl } from "./url-guard";

const DEFAULT_TIMEOUT_MS = 8000;
const FRIGATE_EVENT_ID_REGEX = /^[a-zA-Z0-9._-]+$/;
const SAFE_CAMERA_NAME_REGEX = /^[a-zA-Z0-9._-]+$/;

export const FRIGATE_ASSETS = ["thumbnail.jpg", "snapshot.jpg", "clip.mp4"] as const;
export type FrigateAsset = (typeof FRIGATE_ASSETS)[number];

export function isValidFrigateEventId(id: string): boolean {
  if (!id || id === "." || id === ".." || id.length > 160) return false;
  return FRIGATE_EVENT_ID_REGEX.test(id);
}

export function isValidFrigateAsset(asset: string): asset is FrigateAsset {
  return (FRIGATE_ASSETS as readonly string[]).includes(asset);
}

export function isSafeFrigateCameraName(name: string): boolean {
  if (!name || name === "." || name === ".." || name.length > 120) return false;
  return SAFE_CAMERA_NAME_REGEX.test(name);
}

export function buildFrigateAuthHeaders(auth: {
  username?: string;
  password?: string;
  token?: string;
}): Record<string, string> {
  if (auth.token && auth.token.trim().length > 0) {
    return { Authorization: `Bearer ${auth.token.trim()}` };
  }
  if (auth.username && auth.password) {
    const encoded = Buffer.from(`${auth.username}:${auth.password}`, "utf8").toString("base64");
    return { Authorization: `Basic ${encoded}` };
  }
  return {};
}

export function normalizeFrigateEvent(raw: Record<string, unknown>): FrigateEvent | null {
  const id = typeof raw.id === "string" ? raw.id : "";
  if (!isValidFrigateEventId(id)) return null;

  const camera = typeof raw.camera === "string" ? raw.camera : "unknown";
  const label = typeof raw.label === "string" ? raw.label : "unknown";

  const nestedData =
    raw.data && typeof raw.data === "object" ? (raw.data as Record<string, unknown>) : null;
  const rawScore =
    typeof raw.top_score === "number"
      ? raw.top_score
      : typeof nestedData?.top_score === "number"
        ? nestedData.top_score
        : null;
  const topScore = rawScore !== null && Number.isFinite(rawScore) ? rawScore : null;

  const startTime =
    typeof raw.start_time === "number" && Number.isFinite(raw.start_time) ? raw.start_time : 0;
  const endTime =
    typeof raw.end_time === "number" && Number.isFinite(raw.end_time) ? raw.end_time : null;
  const hasClip = raw.has_clip === true;
  const hasSnapshot = raw.has_snapshot !== false;

  const encodedId = encodeURIComponent(id);
  return {
    id,
    camera,
    label,
    topScore,
    startTime,
    endTime,
    hasClip,
    hasSnapshot,
    thumbnailUrl: `/api/frigate/events/${encodedId}/thumbnail.jpg`,
    snapshotUrl: `/api/frigate/events/${encodedId}/snapshot.jpg`,
    clipUrl: hasClip ? `/api/frigate/events/${encodedId}/clip.mp4` : null,
  };
}

export function getValidatedFrigateTarget() {
  const config = getFrigateConnectionConfig();
  if (!config) return null;
  const guard = validateUpstreamUrl(config.url);
  if (!guard.ok) return null;
  return {
    ...config,
    url: guard.url,
  };
}

/**
 * Permintaan ke Frigate memakai target tervalidasi; `path` diawali "/".
 * `timeoutMs` hanya berlaku sampai header respons diterima, sehingga streaming body tidak terpotong.
 * Pemanggil yang perlu membatasi pembacaan body memberikan `signal` sendiri.
 */
export async function frigateRequest(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const target = getValidatedFrigateTarget();
  if (!target) {
    throw new Error("FRIGATE_DISABLED");
  }
  if (!path.startsWith("/")) {
    throw new Error("INVALID_PATH");
  }

  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal, headers, ...rest } = init;
  const merged = new Headers(headers);
  for (const [key, value] of Object.entries(buildFrigateAuthHeaders(target))) {
    merged.set(key, value);
  }

  const headerTimeout = new AbortController();
  const timer = setTimeout(
    () => headerTimeout.abort(new DOMException("Timeout menunggu Frigate", "TimeoutError")),
    timeoutMs,
  );
  try {
    return await fetch(`${target.url}${path}`, {
      ...rest,
      cache: "no-store",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, headerTimeout.signal]) : headerTimeout.signal,
      headers: merged,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function testFrigateConnection(params: {
  url: string;
  username?: string;
  password?: string;
  token?: string;
}): Promise<{
  ok: boolean;
  version?: string;
  cameras: string[];
  latencyMs?: number;
  error?: string;
}> {
  const guard = validateUpstreamUrl(params.url);
  if (!guard.ok) {
    return { ok: false, cameras: [], error: guard.error };
  }

  let username = params.username?.trim() || undefined;
  let password = params.password && params.password.length > 0 ? params.password : undefined;
  let token = params.token?.trim() || undefined;

  // Reuse stored credentials only when testing the same saved Frigate URL.
  const stored = getFrigateConnectionConfig();
  const savedFrigateUrl = getAdminConfig().frigate.url;
  const savedGuard = savedFrigateUrl ? validateUpstreamUrl(savedFrigateUrl) : null;
  if (stored && savedGuard?.ok && savedGuard.url === guard.url) {
    if (!username) username = stored.username;
    if (!password && !token) {
      password = stored.password;
      token = stored.token;
    }
  }

  const secretsToRedact = [password ?? "", token ?? ""].filter(Boolean);
  const authHeaders = buildFrigateAuthHeaders({ username, password, token });
  const startedAt = Date.now();

  try {
    const versionRes = await fetch(`${guard.url}/api/version`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      headers: { Accept: "text/plain, application/json", ...authHeaders },
    });
    if (versionRes.status === 401 || versionRes.status === 403) {
      return { ok: false, cameras: [], error: "Kredensial Frigate ditolak (401/403)" };
    }
    if (!versionRes.ok) {
      return {
        ok: false,
        cameras: [],
        error: `Frigate mengembalikan status HTTP ${versionRes.status}`,
      };
    }

    const versionText = (await versionRes.text()).trim().replace(/^"|"$/g, "");
    const cameras: string[] = [];

    try {
      const cfgRes = await fetch(`${guard.url}/api/config`, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        headers: { Accept: "application/json", ...authHeaders },
      });
      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as { cameras?: Record<string, unknown> };
        if (cfg.cameras && typeof cfg.cameras === "object") {
          for (const camName of Object.keys(cfg.cameras)) {
            if (isSafeFrigateCameraName(camName)) {
              cameras.push(camName);
            }
          }
          cameras.sort((a, b) => a.localeCompare(b));
        }
      }
    } catch {
      // Version check succeeded even if /api/config is restricted.
    }

    return {
      ok: true,
      version: versionText || undefined,
      cameras,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      cameras: [],
      error: sanitizeErrorMessage(err, "Tidak dapat terhubung ke Frigate", secretsToRedact),
    };
  }
}

export async function fetchFrigateEvents(params: {
  camera?: string;
  label?: string;
  limit?: number;
}): Promise<FrigateEvent[]> {
  const target = getValidatedFrigateTarget();
  if (!target) {
    throw new Error("FRIGATE_DISABLED");
  }

  const safeLimit = Math.min(Math.max(Math.trunc(params.limit ?? 20), 1), 50);
  const url = new URL(`${target.url}/api/events`);
  url.searchParams.set("limit", String(safeLimit));
  if (params.camera && params.camera.trim() && params.camera.trim() !== "all") {
    const cam = params.camera.trim();
    if (!isSafeFrigateCameraName(cam)) {
      throw new Error("INVALID_CAMERA");
    }
    url.searchParams.set("camera", cam);
  }
  if (params.label && params.label.trim() && params.label.trim() !== "all") {
    url.searchParams.set("label", params.label.trim().slice(0, 40));
  }

  const res = await fetch(url.toString(), {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      ...buildFrigateAuthHeaders(target),
    },
  });
  if (!res.ok) {
    throw new Error(`Frigate HTTP ${res.status}`);
  }

  const body = (await res.json()) as unknown;
  if (!Array.isArray(body)) {
    throw new Error("Format event Frigate tidak valid");
  }

  const events: FrigateEvent[] = [];
  for (const item of body) {
    if (!item || typeof item !== "object") continue;
    const normalized = normalizeFrigateEvent(item as Record<string, unknown>);
    if (normalized) events.push(normalized);
  }
  return events;
}

export async function fetchFrigateAsset(
  id: string,
  asset: FrigateAsset,
  rangeHeader?: string | null,
  signal?: AbortSignal,
): Promise<Response> {
  if (!isValidFrigateEventId(id)) {
    throw new Error("INVALID_EVENT_ID");
  }
  if (!isValidFrigateAsset(asset)) {
    throw new Error("INVALID_ASSET");
  }

  const target = getValidatedFrigateTarget();
  if (!target) {
    throw new Error("FRIGATE_DISABLED");
  }

  const headers: Record<string, string> = {
    ...buildFrigateAuthHeaders(target),
  };
  if (asset === "clip.mp4" && rangeHeader) {
    headers.Range = rangeHeader;
  }

  const timeoutSignal = AbortSignal.timeout(asset === "clip.mp4" ? 30_000 : DEFAULT_TIMEOUT_MS);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  return fetch(`${target.url}/api/events/${encodeURIComponent(id)}/${asset}`, {
    cache: "no-store",
    redirect: "error",
    signal: fetchSignal,
    headers,
  });
}

export async function fetchFrigateCameraStream(
  frigateCamera: string,
  mode: CameraStreamMode,
  signal?: AbortSignal,
): Promise<Response> {
  if (!isSafeFrigateCameraName(frigateCamera)) {
    throw new Error("INVALID_CAMERA");
  }

  const target = getValidatedFrigateTarget();
  if (!target) {
    throw new Error("FRIGATE_DISABLED");
  }

  const endpoint =
    mode === "mjpeg"
      ? `${target.url}/api/${encodeURIComponent(frigateCamera)}`
      : `${target.url}/api/${encodeURIComponent(frigateCamera)}/latest.jpg`;

  const fetchSignal =
    mode === "mjpeg"
      ? signal
      : signal
        ? AbortSignal.any([signal, AbortSignal.timeout(DEFAULT_TIMEOUT_MS)])
        : AbortSignal.timeout(DEFAULT_TIMEOUT_MS);

  return fetch(endpoint, {
    cache: "no-store",
    redirect: "error",
    signal: fetchSignal,
    headers: buildFrigateAuthHeaders(target),
  });
}

export async function resolveCameraStream(params: {
  device: DeviceItem;
  mode: CameraStreamMode;
  source?: CameraSource;
  signal?: AbortSignal;
}): Promise<{ response: Response; actualSource: "frigate" | "ha"; fallback: boolean }> {
  const meta = (params.device.meta ?? {}) as Partial<CameraMeta>;
  const preferredSource: CameraSource =
    params.source ?? (meta.source === "ha" || meta.source === "frigate" ? meta.source : "auto");
  const frigateCamera =
    typeof meta.frigateCamera === "string" && isSafeFrigateCameraName(meta.frigateCamera.trim())
      ? meta.frigateCamera.trim()
      : null;

  const frigateReady = Boolean(getValidatedFrigateTarget() && frigateCamera);

  if (preferredSource === "frigate") {
    if (!frigateReady || !frigateCamera) {
      throw new Error("Frigate belum dikonfigurasi untuk kamera ini");
    }
    const res = await fetchFrigateCameraStream(frigateCamera, params.mode, params.signal);
    if (!res.ok || !res.body) {
      throw new Error(`Frigate mengembalikan status HTTP ${res.status}`);
    }
    return { response: res, actualSource: "frigate", fallback: false };
  }

  let didFallback = false;
  if (preferredSource === "auto" && frigateReady && frigateCamera) {
    try {
      const res = await fetchFrigateCameraStream(frigateCamera, params.mode, params.signal);
      if (res.ok && res.body) {
        return { response: res, actualSource: "frigate", fallback: false };
      }
      didFallback = true;
    } catch {
      if (params.signal?.aborted) throw new Error("Permintaan dibatalkan");
      didFallback = true;
    }
  }

  const haPath =
    params.mode === "mjpeg"
      ? `/api/camera_proxy_stream/${encodeURIComponent(params.device.entityId)}`
      : `/api/camera_proxy/${encodeURIComponent(params.device.entityId)}`;

  const haRes = await haFetch(haPath, {
    signal: params.signal,
    disableTimeout: params.mode === "mjpeg",
  });
  return { response: haRes, actualSource: "ha", fallback: didFallback };
}
