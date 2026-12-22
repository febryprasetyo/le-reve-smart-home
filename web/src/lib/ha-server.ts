import { getAdminConfig, getHaConnectionConfig } from "./config-repo";
import type { DiscoveredEntity } from "./config-schema";
import { validateUpstreamUrl } from "./url-guard";

const DEFAULT_TIMEOUT_MS = 8000;

export function sanitizeErrorMessage(
  err: unknown,
  fallback: string,
  secrets: string[] = [],
): string {
  let msg = err instanceof Error ? err.message : fallback;
  if (!msg || msg.trim().length === 0) return fallback;

  // Strip any secret value that could appear inside an error string.
  for (const s of secrets) {
    if (s && s.length >= 4) {
      msg = msg.split(s).join("[redacted]");
    }
  }

  // Strip potential bearer tokens or stack-like paths.
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]");
  msg = msg.replace(/[A-Za-z]:\\[^\s]+/g, "[path]");
  msg = msg.replace(/\/(?:app|home|usr|var|tmp|etc)\/[^\s]+/g, "[path]");

  if (msg.length > 200) {
    return fallback;
  }
  return msg;
}

export function isHaConfigured(): boolean {
  return getHaConnectionConfig() !== null;
}

export interface HaFetchOptions extends RequestInit {
  timeoutMs?: number;
  disableTimeout?: boolean;
}

function buildSignal(options?: HaFetchOptions): AbortSignal | undefined {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (options?.disableTimeout) {
    return options.signal ?? undefined;
  }
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (options?.signal) {
    return AbortSignal.any([options.signal, timeoutSignal]);
  }
  return timeoutSignal;
}

export async function haFetch(path: string, init?: HaFetchOptions): Promise<Response> {
  const config = getHaConnectionConfig();
  if (!config) {
    throw new Error("Koneksi Home Assistant belum dikonfigurasi");
  }

  const guard = validateUpstreamUrl(config.url);
  if (!guard.ok) {
    throw new Error(guard.error);
  }

  const { timeoutMs, disableTimeout, headers, signal: _rawSignal, ...rest } = init ?? {};
  const signal = buildSignal({ timeoutMs, disableTimeout, signal: _rawSignal });
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  return fetch(`${guard.url}${normalizedPath}`, {
    ...rest,
    cache: "no-store",
    redirect: "error",
    signal,
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

function resolveHaTarget(params?: { url?: string; token?: string }): {
  url: string;
  token: string;
} | { error: string } {
  const stored = getHaConnectionConfig();
  const rawUrl = params?.url?.trim() ?? "";

  if (!rawUrl) {
    if (!stored) {
      return { error: "URL dan token Home Assistant belum dikonfigurasi" };
    }
    const guard = validateUpstreamUrl(stored.url);
    if (!guard.ok) return { error: guard.error };
    const token = params?.token?.trim() || stored.token;
    return { url: guard.url, token };
  }

  const guard = validateUpstreamUrl(rawUrl);
  if (!guard.ok) return { error: guard.error };

  const suppliedToken = params?.token?.trim() ?? "";
  if (suppliedToken) {
    return { url: guard.url, token: suppliedToken };
  }

  // Reuse stored token only when target URL matches the saved HA URL.
  const adminHaUrl = getAdminConfig().ha.url;
  const savedGuard = adminHaUrl ? validateUpstreamUrl(adminHaUrl) : null;
  if (stored && savedGuard?.ok && savedGuard.url === guard.url) {
    return { url: guard.url, token: stored.token };
  }

  return { error: "Token Home Assistant wajib diisi" };
}

export async function testHaConnection(params: {
  url: string;
  token?: string;
}): Promise<{
  ok: boolean;
  version?: string;
  entityCount?: number;
  latencyMs?: number;
  error?: string;
}> {
  const target = resolveHaTarget(params);
  if ("error" in target) {
    return { ok: false, error: target.error };
  }

  const startedAt = Date.now();
  const headers = {
    Authorization: `Bearer ${target.token}`,
    Accept: "application/json",
  };

  try {
    const configRes = await fetch(`${target.url}/api/config`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      headers,
    });
    if (configRes.status === 401 || configRes.status === 403) {
      return { ok: false, error: "Token Home Assistant ditolak (401/403)" };
    }
    if (!configRes.ok) {
      return { ok: false, error: `Home Assistant mengembalikan status HTTP ${configRes.status}` };
    }

    const configData = (await configRes.json()) as { version?: unknown };
    const version = typeof configData.version === "string" ? configData.version : undefined;

    let entityCount: number | undefined;
    try {
      const statesRes = await fetch(`${target.url}/api/states`, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        headers,
      });
      if (statesRes.ok) {
        const statesData = (await statesRes.json()) as unknown;
        if (Array.isArray(statesData)) {
          entityCount = statesData.length;
        }
      }
    } catch {
      // Version check succeeded; entityCount stays optional if states is slow.
    }

    return {
      ok: true,
      version,
      entityCount,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(
        err,
        "Tidak dapat terhubung ke Home Assistant",
        [target.token],
      ),
    };
  }
}

interface RawHaState {
  entity_id?: unknown;
  state?: unknown;
  attributes?: Record<string, unknown>;
}

export async function discoverHaEntities(params?: {
  url?: string;
  token?: string;
  domain?: string;
}): Promise<{ ok: true; entities: DiscoveredEntity[] } | { ok: false; error: string }> {
  const target = resolveHaTarget(params);
  if ("error" in target) {
    return { ok: false, error: target.error };
  }

  try {
    const res = await fetch(`${target.url}/api/states`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${target.token}`,
        Accept: "application/json",
      },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: "Token Home Assistant ditolak (401/403)" };
    }
    if (!res.ok) {
      return { ok: false, error: `Home Assistant mengembalikan status HTTP ${res.status}` };
    }

    const rawList = (await res.json()) as unknown;
    if (!Array.isArray(rawList)) {
      return { ok: false, error: "Format respons /api/states tidak valid" };
    }

    const domainFilter = params?.domain?.trim().toLowerCase() ?? "";
    const entities: DiscoveredEntity[] = [];

    for (const item of rawList as RawHaState[]) {
      if (typeof item?.entity_id !== "string") continue;
      const dotIdx = item.entity_id.indexOf(".");
      if (dotIdx <= 0) continue;
      const domain = item.entity_id.slice(0, dotIdx);
      if (domainFilter && domain !== domainFilter) continue;

      const attrs = item.attributes && typeof item.attributes === "object" ? item.attributes : {};
      const friendlyName =
        typeof attrs.friendly_name === "string" && attrs.friendly_name.trim().length > 0
          ? attrs.friendly_name.trim()
          : item.entity_id;

      const entry: DiscoveredEntity = {
        entity_id: item.entity_id,
        domain,
        friendly_name: friendlyName,
        state: typeof item.state === "string" ? item.state : String(item.state ?? "unknown"),
      };
      if (typeof attrs.device_class === "string") {
        entry.device_class = attrs.device_class;
      }
      if (typeof attrs.unit_of_measurement === "string") {
        entry.unit_of_measurement = attrs.unit_of_measurement;
      }
      entities.push(entry);
    }

    entities.sort((a, b) => {
      const domCmp = a.domain.localeCompare(b.domain);
      if (domCmp !== 0) return domCmp;
      return a.friendly_name.localeCompare(b.friendly_name);
    });

    return { ok: true, entities };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(
        err,
        "Gagal mengambil daftar entity dari Home Assistant",
        [target.token],
      ),
    };
  }
}
