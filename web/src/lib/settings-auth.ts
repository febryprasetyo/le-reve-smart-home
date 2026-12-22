import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { clientIp, isLocalRequest } from "./auth";
import {
  getEffectiveAuthSecret,
  hasPasswordConfigured,
  isEnvPasswordOverride,
  MIN_AUTH_SECRET_LENGTH,
  verifyEffectivePassword,
} from "./auth-store";

export { hasPasswordConfigured, isEnvPasswordOverride };

export const ADMIN_COOKIE = "lereve_admin";
export const ADMIN_TTL_MINUTES = 30;
export const ADMIN_TTL_MS = ADMIN_TTL_MINUTES * 60_000;
export const ADMIN_MAX_AGE_SEC = ADMIN_TTL_MINUTES * 60;

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60_000;
const fails = new Map<string, { count: number; until: number }>();

export function isAdminAuthConfigured(): boolean {
  try {
    return hasPasswordConfigured() && getEffectiveAuthSecret().length >= MIN_AUTH_SECRET_LENGTH;
  } catch {
    return false;
  }
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function signAdmin(exp: string): string {
  // Domain prefix separates lereve_admin signatures from lereve_session tokens.
  return createHmac("sha256", getEffectiveAuthSecret()).update(`admin:${exp}`).digest("base64url");
}

export function checkAdminPassword(input: string): boolean {
  if (!isAdminAuthConfigured()) return false;
  return verifyEffectivePassword(input);
}

export function createAdminToken(now = Date.now()): string {
  const exp = String(now + ADMIN_TTL_MS);
  return `${exp}.${signAdmin(exp)}`;
}

export function verifyAdminToken(token: string | undefined, now = Date.now()): boolean {
  if (!isAdminAuthConfigured() || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [exp, sig] = parts;
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  const expMs = Number(exp);
  if (!Number.isFinite(expMs) || expMs < now) return false;
  return safeEqual(sig, signAdmin(exp));
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function getAdminCookieValue(request: NextRequest | Request): string | undefined {
  if ("cookies" in request && typeof request.cookies?.get === "function") {
    return request.cookies.get(ADMIN_COOKIE)?.value;
  }
  return parseCookieHeader(request.headers.get("cookie"), ADMIN_COOKIE);
}

export function isSecureCookieRequest(headers: Headers, protocol?: string): boolean {
  const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwardedProto === "https") return true;
  if (protocol?.toLowerCase() === "https:") return true;
  return !isLocalRequest(headers);
}

export function checkRateLimit(
  ip: string,
  now = Date.now(),
): { limited: boolean; retryMinutes: number } {
  const entry = fails.get(ip);
  if (!entry || entry.until <= now) {
    return { limited: false, retryMinutes: 0 };
  }
  if (entry.count >= MAX_FAILS) {
    return {
      limited: true,
      retryMinutes: Math.max(1, Math.ceil((entry.until - now) / 60_000)),
    };
  }
  return { limited: false, retryMinutes: 0 };
}

export function recordLoginFailure(ip: string, now = Date.now()): void {
  const entry = fails.get(ip);
  const fresh = !entry || entry.until <= now;
  fails.set(ip, {
    count: fresh ? 1 : entry.count + 1,
    until: fresh ? now + WINDOW_MS : entry.until,
  });
}

export function clearRateLimit(ip: string): void {
  fails.delete(ip);
}

export function resetRateLimits(): void {
  fails.clear();
}

export function getAdminClientIp(headers: Headers): string {
  return clientIp(headers);
}

/**
 * Guards admin-only settings routes. Returns null when authorized,
 * or a 503 / 401 NextResponse when fail-closed or locked.
 */
export function requireAdmin(request: NextRequest | Request): NextResponse | null {
  if (!isAdminAuthConfigured()) {
    return NextResponse.json(
      { error: "Autentikasi admin belum dikonfigurasi di server." },
      { status: 503 },
    );
  }
  const token = getAdminCookieValue(request);
  if (!verifyAdminToken(token)) {
    return NextResponse.json(
      { error: "Pengaturan terkunci. Buka kunci terlebih dahulu." },
      { status: 401 },
    );
  }
  return null;
}

export function setAdminCookie(
  res: NextResponse,
  headers: Headers,
  protocol?: string,
  now = Date.now(),
): string {
  const expiresAt = new Date(now + ADMIN_TTL_MS).toISOString();
  res.cookies.set(ADMIN_COOKIE, createAdminToken(now), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookieRequest(headers, protocol),
    path: "/",
    maxAge: ADMIN_MAX_AGE_SEC,
  });
  return expiresAt;
}

export function clearAdminCookie(res: NextResponse): void {
  res.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
