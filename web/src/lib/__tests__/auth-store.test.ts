import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getEffectiveAuthSecret,
  getSecretFilePath,
  getStoredPasswordHash,
  hasPasswordConfigured,
  isEnvPasswordOverride,
  resetAuthStoreCache,
  setStoredPassword,
  verifyEffectivePassword,
} from "@/lib/auth-store";
import { exportBackup, getPublicConfig, listAuditLogs } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";

describe("auth-store", () => {
  const origDbPath = process.env.LE_REVE_DB_PATH;
  const origAuthSecret = process.env.AUTH_SECRET;
  const origPassword = process.env.DASHBOARD_PASSWORD;
  let tempDir = "";

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-auth-store-"));
    process.env.LE_REVE_DB_PATH = path.join(tempDir, "le-reve.db");
    delete process.env.AUTH_SECRET;
    delete process.env.DASHBOARD_PASSWORD;
    resetAuthStoreCache();
    closeDb();
  });

  afterEach(() => {
    closeDb();
    resetAuthStoreCache();
    if (origDbPath === undefined) delete process.env.LE_REVE_DB_PATH;
    else process.env.LE_REVE_DB_PATH = origDbPath;
    if (origAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = origAuthSecret;
    if (origPassword === undefined) delete process.env.DASHBOARD_PASSWORD;
    else process.env.DASHBOARD_PASSWORD = origPassword;
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("auto-generates and persists .secret next to DB when AUTH_SECRET env is unset", () => {
    const first = getEffectiveAuthSecret();
    expect(first.length).toBeGreaterThanOrEqual(43);

    const secretPath = getSecretFilePath();
    expect(secretPath).toBe(path.join(tempDir, ".secret"));
    expect(fs.existsSync(secretPath)).toBe(true);
    expect(fs.readFileSync(secretPath, "utf8").trim()).toBe(first);

    // Must persist identically across cache resets
    resetAuthStoreCache();
    expect(getEffectiveAuthSecret()).toBe(first);
  });

  it("prefers AUTH_SECRET env (>= 32 chars) over .secret file", () => {
    const envSecret = "env-provided-secret-at-least-32-chars-long";
    process.env.AUTH_SECRET = envSecret;

    expect(getEffectiveAuthSecret()).toBe(envSecret);
    expect(fs.existsSync(getSecretFilePath())).toBe(false);
  });

  it("reports hasPasswordConfigured as false on fresh DB without DASHBOARD_PASSWORD env", () => {
    expect(isEnvPasswordOverride()).toBe(false);
    expect(getStoredPasswordHash()).toBeNull();
    expect(hasPasswordConfigured()).toBe(false);
    expect(verifyEffectivePassword("anything")).toBe(false);
  });

  it("validates minimum length, stores salted scrypt hash, logs audit without password, and verifies correctly", () => {
    expect(() => setStoredPassword("short")).toThrow();
    expect(hasPasswordConfigured()).toBe(false);

    const chosen = "RahasiaRumahKu#2026";
    setStoredPassword(chosen, "192.168.1.25", "password_bootstrap");

    expect(hasPasswordConfigured()).toBe(true);
    expect(isEnvPasswordOverride()).toBe(false);

    const stored = getStoredPasswordHash();
    expect(stored).not.toBeNull();
    expect(stored!.startsWith("scrypt$")).toBe(true);
    expect(stored).not.toContain(chosen);

    expect(verifyEffectivePassword(chosen)).toBe(true);
    expect(verifyEffectivePassword("salah-banget")).toBe(false);

    // Audit trail must exist and never contain plaintext password or hash
    const logs = listAuditLogs(10);
    expect(logs.length).toBe(1);
    expect(logs[0].action).toBe("password_bootstrap");
    expect(logs[0].summary).not.toContain(chosen);
    expect(logs[0].summary).not.toContain(stored!);
  });

  it("prioritizes DASHBOARD_PASSWORD env override over stored SQLite hash", () => {
    setStoredPassword("DatabasePassword123", "192.168.1.10", "password_bootstrap");
    process.env.DASHBOARD_PASSWORD = "EmergencyEnvPassword!";

    expect(isEnvPasswordOverride()).toBe(true);
    expect(hasPasswordConfigured()).toBe(true);
    expect(verifyEffectivePassword("EmergencyEnvPassword!")).toBe(true);
    expect(verifyEffectivePassword("DatabasePassword123")).toBe(false);
  });

  it("never exposes passwordHash or .secret in public config or backup export", () => {
    const secret = getEffectiveAuthSecret();
    setStoredPassword("SuperSecretPass99", "192.168.1.10", "password_bootstrap");
    const hash = getStoredPasswordHash()!;

    const publicJson = JSON.stringify(getPublicConfig());
    const backupJson = JSON.stringify(exportBackup());

    expect(publicJson).not.toContain(hash);
    expect(publicJson).not.toContain("passwordHash");
    expect(publicJson).not.toContain(secret);

    expect(backupJson).not.toContain(hash);
    expect(backupJson).not.toContain("passwordHash");
    expect(backupJson).not.toContain(secret);
  });
});
