import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAuthStoreCache, setStoredPassword } from "@/lib/auth-store";
import { closeDb } from "@/lib/db";
import {
  ADMIN_COOKIE,
  ADMIN_TTL_MS,
  checkAdminPassword,
  checkRateLimit,
  createAdminToken,
  isAdminAuthConfigured,
  isSecureCookieRequest,
  recordLoginFailure,
  requireAdmin,
  resetRateLimits,
  verifyAdminToken,
} from "@/lib/settings-auth";

const TEST_PASSWORD = "correct-horse-battery-staple";
const TEST_SECRET = "0123456789abcdef0123456789abcdef-extra";

function createLegacySessionToken(secret: string, expMs: number): string {
  const exp = String(expMs);
  const sig = createHmac("sha256", secret).update(exp).digest("base64url");
  return `${exp}.${sig}`;
}

describe("settings-auth", () => {
  const origPassword = process.env.DASHBOARD_PASSWORD;
  const origSecret = process.env.AUTH_SECRET;
  const origDbPath = process.env.LE_REVE_DB_PATH;
  let tempDir = "";

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-settings-auth-"));
    process.env.LE_REVE_DB_PATH = path.join(tempDir, "le-reve.db");
    process.env.DASHBOARD_PASSWORD = TEST_PASSWORD;
    process.env.AUTH_SECRET = TEST_SECRET;
    resetAuthStoreCache();
    closeDb();
    resetRateLimits();
  });

  afterEach(() => {
    closeDb();
    resetAuthStoreCache();
    if (origDbPath === undefined) delete process.env.LE_REVE_DB_PATH;
    else process.env.LE_REVE_DB_PATH = origDbPath;
    if (origPassword === undefined) delete process.env.DASHBOARD_PASSWORD;
    else process.env.DASHBOARD_PASSWORD = origPassword;
    if (origSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = origSecret;
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    resetRateLimits();
    vi.restoreAllMocks();
  });

  it("reports fail-closed when no password exists in env or DB, and works zero-env once stored in DB", () => {
    expect(isAdminAuthConfigured()).toBe(true);

    // No env password and empty DB -> fail closed
    delete process.env.DASHBOARD_PASSWORD;
    delete process.env.AUTH_SECRET;
    expect(isAdminAuthConfigured()).toBe(false);
    expect(checkAdminPassword("")).toBe(false);

    // Once password is created in SQLite, AUTH_SECRET is auto-generated and auth is configured
    setStoredPassword("ZeroEnvPass#2026", "192.168.1.20", "password_bootstrap");
    expect(isAdminAuthConfigured()).toBe(true);
    expect(checkAdminPassword("ZeroEnvPass#2026")).toBe(true);
    expect(checkAdminPassword("wrong")).toBe(false);
  });

  it("creates and verifies domain-separated lereve_admin tokens with 30 minute TTL", () => {
    const now = 1_700_000_000_000;
    const token = createAdminToken(now);

    expect(verifyAdminToken(token, now)).toBe(true);
    expect(verifyAdminToken(token, now + ADMIN_TTL_MS - 1000)).toBe(true);
    expect(verifyAdminToken(token, now + ADMIN_TTL_MS + 1)).toBe(false);

    // Tampered token must fail
    const [exp, sig] = token.split(".");
    const flipped = `${exp}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`;
    expect(verifyAdminToken(flipped, now)).toBe(false);

    // Legacy lereve_session token (without "admin:" domain prefix) must be rejected
    const sessionToken = createLegacySessionToken(TEST_SECRET, now + ADMIN_TTL_MS);
    expect(verifyAdminToken(sessionToken, now)).toBe(false);
  });

  it("uses cookie name lereve_admin separate from lereve_session", () => {
    expect(ADMIN_COOKIE).toBe("lereve_admin");
  });

  it("enforces IP rate limiting at 5 failed attempts per 15 minutes", () => {
    const now = 1_700_000_000_000;
    const ip = "192.168.1.50";

    for (let i = 0; i < 4; i++) {
      expect(checkRateLimit(ip, now).limited).toBe(false);
      recordLoginFailure(ip, now);
    }

    expect(checkRateLimit(ip, now).limited).toBe(false);
    recordLoginFailure(ip, now);

    const blocked = checkRateLimit(ip, now + 60_000);
    expect(blocked.limited).toBe(true);
    expect(blocked.retryMinutes).toBeGreaterThanOrEqual(1);

    // Different IP is unaffected
    expect(checkRateLimit("192.168.1.51", now + 60_000).limited).toBe(false);

    // After 15 minutes window expires, IP can try again
    expect(checkRateLimit(ip, now + 15 * 60_000 + 1).limited).toBe(false);
  });

  it("requireAdmin returns 503 when no password configured, 401 when locked, and null when unlocked", () => {
    const makeReq = (cookieHeader?: string) =>
      new Request("http://localhost:3000/api/settings", {
        headers: cookieHeader ? { cookie: cookieHeader } : {},
      });

    // 401 when no cookie
    const unauth = requireAdmin(makeReq());
    expect(unauth?.status).toBe(401);

    // 401 when only lereve_session is provided
    const sessionOnly = createLegacySessionToken(TEST_SECRET, Date.now() + ADMIN_TTL_MS);
    expect(requireAdmin(makeReq(`lereve_session=${sessionOnly}`))?.status).toBe(401);

    // null when valid lereve_admin is provided
    const adminToken = createAdminToken();
    expect(requireAdmin(makeReq(`${ADMIN_COOKIE}=${adminToken}`))).toBeNull();

    // 503 when no password exists in env or DB (fail closed)
    delete process.env.DASHBOARD_PASSWORD;
    const misconfigured = requireAdmin(makeReq(`${ADMIN_COOKIE}=${adminToken}`));
    expect(misconfigured?.status).toBe(503);
  });

  it("sets Secure cookie flag only for HTTPS / forwarded HTTPS / remote requests", () => {
    expect(isSecureCookieRequest(new Headers({ host: "localhost:3000" }), "http:")).toBe(false);
    expect(isSecureCookieRequest(new Headers({ host: "192.168.1.10:3000" }), "http:")).toBe(false);
    expect(
      isSecureCookieRequest(
        new Headers({ host: "192.168.1.10:3000", "x-forwarded-proto": "https" }),
        "http:",
      ),
    ).toBe(true);
    expect(
      isSecureCookieRequest(new Headers({ host: "home.example.com" }), "https:"),
    ).toBe(true);
    expect(
      isSecureCookieRequest(
        new Headers({ host: "home.example.com", "cf-ray": "abc123" }),
        "http:",
      ),
    ).toBe(true);
  });
});
