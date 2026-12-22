export type UrlGuardResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "metadata.internal",
]);

function isBlockedIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;

  // Link-local / cloud metadata range 169.254.0.0/16
  if (nums[0] === 169 && nums[1] === 254) return true;

  return false;
}

function isBlockedIpv6(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(":")) return false;

  // AWS IMDSv2 IPv6 endpoint (fd00:ec2::254) and prefix
  if (host === "fd00:ec2::254" || host.startsWith("fd00:ec2:")) return true;

  // Link-local IPv6 range fe80::/10
  if (/^fe[89ab][0-9a-f]?:/.test(host)) return true;

  // IPv4-mapped IPv6 addresses like ::ffff:169.254.169.254 or ::ffff:a9fe:a9fe
  const mappedPrefix = "::ffff:";
  if (host.startsWith(mappedPrefix)) {
    const rest = host.slice(mappedPrefix.length);
    if (isBlockedIpv4(rest)) return true;
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const high = Number.parseInt(hexMatch[1], 16);
      const oct1 = (high >> 8) & 0xff;
      const oct2 = high & 0xff;
      if (oct1 === 169 && oct2 === 254) return true;
    }
  }

  return false;
}

function hasRawUserinfo(input: string): boolean {
  const afterScheme = input.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");
  const authority = afterScheme.split(/[/?#]/)[0] ?? "";
  return authority.includes("@");
}

/**
 * Validasi URL upstream Home Assistant / Frigate.
 * Mengizinkan alamat LAN (RFC1918), .local, localhost, dan hostname Docker,
 * namun menolak skema non-http(s), userinfo/kredensial di URL, karakter kontrol,
 * serta alamat link-local / cloud metadata (anti-SSRF).
 */
export function validateUpstreamUrl(raw: string): UrlGuardResult {
  if (typeof raw !== "string") {
    return { ok: false, error: "URL tidak valid" };
  }
  if (CONTROL_CHARS.test(raw)) {
    return { ok: false, error: "URL tidak boleh mengandung karakter kontrol" };
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "URL wajib diisi" };
  }
  if (hasRawUserinfo(trimmed)) {
    return { ok: false, error: "URL tidak boleh mengandung username atau password" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Format URL tidak valid" };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return { ok: false, error: "URL hanya boleh menggunakan skema http atau https" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "URL tidak boleh mengandung username atau password" };
  }
  if (!parsed.hostname) {
    return { ok: false, error: "Hostname URL tidak valid" };
  }

  const normalizedHost = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (BLOCKED_HOSTNAMES.has(normalizedHost)) {
    return { ok: false, error: "Alamat metadata cloud tidak diizinkan" };
  }
  if (isBlockedIpv4(normalizedHost) || isBlockedIpv6(normalizedHost)) {
    return { ok: false, error: "Alamat link-local atau metadata cloud tidak diizinkan" };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return { ok: true, url: `${parsed.origin}${cleanPath}` };
}

export function normalizeTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
