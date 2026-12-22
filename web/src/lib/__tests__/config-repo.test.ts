import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  exportBackup,
  getAdminConfig,
  getAllowedEntityIds,
  getDeviceByEntityId,
  getFrigateConnectionConfig,
  getHaConnectionConfig,
  getPublicConfig,
  getSecret,
  importBackup,
  listAuditLogs,
  saveSettings,
} from "../config-repo";
import { closeDb, getDb } from "../db";

const TEST_AUTH_SECRET = "s".repeat(48);

describe("config-repo and sqlite db", () => {
  let tmpDir: string;
  let dbPath: string;
  let prevDbPath: string | undefined;
  let prevAuthSecret: string | undefined;
  let prevHaUrl: string | undefined;
  let prevHaToken: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "le-reve-test-"));
    dbPath = path.join(tmpDir, "nested", "le-reve.db");

    prevDbPath = process.env.LE_REVE_DB_PATH;
    prevAuthSecret = process.env.AUTH_SECRET;
    prevHaUrl = process.env.HA_URL;
    prevHaToken = process.env.HA_TOKEN;

    process.env.LE_REVE_DB_PATH = dbPath;
    process.env.AUTH_SECRET = TEST_AUTH_SECRET;
    delete process.env.HA_URL;
    delete process.env.HA_TOKEN;
    closeDb();
  });

  afterEach(() => {
    closeDb();
    if (prevDbPath === undefined) delete process.env.LE_REVE_DB_PATH;
    else process.env.LE_REVE_DB_PATH = prevDbPath;

    if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuthSecret;

    if (prevHaUrl === undefined) delete process.env.HA_URL;
    else process.env.HA_URL = prevHaUrl;

    if (prevHaToken === undefined) delete process.env.HA_TOKEN;
    else process.env.HA_TOKEN = prevHaToken;

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("creates parent directory and runs idempotent user_version=1 migration with WAL mode", () => {
    const db = getDb();
    expect(fs.existsSync(dbPath)).toBe(true);

    const versionRow = db.prepare("PRAGMA user_version").get() as { user_version: number };
    expect(versionRow.user_version).toBe(1);

    const journalRow = db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    expect(journalRow.journal_mode.toLowerCase()).toBe("wal");

    const fkRow = db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
    expect(fkRow.foreign_keys).toBe(1);

    const timeoutRow = db.prepare("PRAGMA busy_timeout").get() as { timeout: number };
    expect(timeoutRow.timeout).toBe(5000);

    // Reopening must remain idempotent
    closeDb();
    const reopened = getDb();
    const versionAfter = reopened.prepare("PRAGMA user_version").get() as { user_version: number };
    expect(versionAfter.user_version).toBe(1);
  });

  it("persists settings, encrypted secrets, devices, and slots with sanitized public/admin views", () => {
    saveSettings(
      {
        setup: { completed: true },
        ha: { url: "http://192.168.1.10:8123/" },
        haToken: "super-secret-ha-token-9f2a",
        frigate: {
          enabled: true,
          url: "http://frigate:5000/",
          username: "admin",
          defaultMode: "mjpeg",
        },
        frigatePassword: "frigate-password-123",
        branding: { appName: "Villa Melati", subtitle: "Bandung" },
        devices: [
          {
            id: "l1",
            kind: "light",
            entityId: "light.teras",
            name: "Teras",
            icon: "home",
            area: "Luar",
            meta: {},
            sortOrder: 0,
            enabled: true,
          },
          {
            id: "l2",
            kind: "light",
            entityId: "light.gudang",
            name: "Gudang",
            icon: "bulb",
            area: "Belakang",
            meta: {},
            sortOrder: 1,
            enabled: false,
          },
          {
            id: "c1",
            kind: "camera",
            entityId: "camera.carport",
            name: "Carport",
            icon: "camera",
            area: "Luar",
            meta: {
              source: "auto",
              frigateCamera: "carport",
              defaultMode: "snapshot",
              showOnHome: true,
            },
            sortOrder: 0,
            enabled: true,
          },
        ],
        slots: {
          mikrotik_ping: {
            slotKey: "mikrotik_ping",
            entityId: "binary_sensor.ping_mikrotik",
            label: "MikroTik",
            meta: {},
          },
        },
      },
      "192.168.1.50"
    );

    // Raw DB row must not contain plaintext token
    const rawRow = getDb()
      .prepare("SELECT ciphertext, iv, auth_tag FROM secrets WHERE key = ?")
      .get("ha_token") as { ciphertext: string; iv: string; auth_tag: string };
    expect(rawRow.ciphertext).not.toContain("super-secret-ha-token-9f2a");

    expect(getSecret("ha_token")).toBe("super-secret-ha-token-9f2a");
    expect(getSecret("frigate_password")).toBe("frigate-password-123");
    expect(getHaConnectionConfig()).toEqual({
      url: "http://192.168.1.10:8123",
      token: "super-secret-ha-token-9f2a",
    });
    expect(getFrigateConnectionConfig()).toEqual({
      enabled: true,
      url: "http://frigate:5000",
      username: "admin",
      password: "frigate-password-123",
      token: undefined,
      defaultMode: "mjpeg",
    });

    // Public config must have zero secrets and zero internal URLs
    const pub = getPublicConfig();
    expect(pub.setup.completed).toBe(true);
    expect(pub.haConfigured).toBe(true);
    expect(pub.frigateConfigured).toBe(true);
    expect(pub.frigateDefaultMode).toBe("mjpeg");
    expect(pub.branding.appName).toBe("Villa Melati");
    expect(pub.devices.map((d) => d.entityId)).toEqual(["camera.carport", "light.teras"]);
    expect(JSON.stringify(pub)).not.toContain("192.168.1.10");
    expect(JSON.stringify(pub)).not.toContain("frigate:5000");
    expect(JSON.stringify(pub)).not.toContain("9f2a");

    // Admin config must expose flags + 4-char hint only
    const admin = getAdminConfig();
    expect(admin.ha.url).toBe("http://192.168.1.10:8123");
    expect(admin.secrets).toEqual({
      hasHaToken: true,
      haTokenHint: "...9f2a",
      hasFrigatePassword: true,
      hasFrigateToken: false,
    });
    expect(JSON.stringify(admin)).not.toContain("super-secret-ha-token-9f2a");
    expect(JSON.stringify(admin)).not.toContain("frigate-password-123");

    // Whitelist & lookup helpers
    expect(getAllowedEntityIds().sort()).toEqual(
      ["binary_sensor.ping_mikrotik", "camera.carport", "light.teras"].sort()
    );
    expect(getDeviceByEntityId("camera.carport")?.name).toBe("Carport");
    expect(getDeviceByEntityId("light.gudang")).toBeNull();

    // Audit log must record action without secrets
    const logs = listAuditLogs();
    expect(logs.length).toBeGreaterThan(0);
    expect(logs[0].clientIp).toBe("192.168.1.50");
    expect(JSON.stringify(logs)).not.toContain("super-secret-ha-token-9f2a");
  });

  it("handles decryption failure gracefully when AUTH_SECRET changes", () => {
    saveSettings({
      ha: { url: "http://192.168.1.10:8123" },
      haToken: "original-secret-token-1234",
    });

    process.env.AUTH_SECRET = "z".repeat(48);
    expect(getSecret("ha_token")).toBeNull();
    expect(getHaConnectionConfig()).toBeNull();

    const admin = getAdminConfig();
    expect(admin.secrets.hasHaToken).toBe(false);
    expect(admin.secrets.haTokenHint).toBeNull();

    const pub = getPublicConfig();
    expect(pub.haConfigured).toBe(false);
  });

  it("detects legacy HA_URL and HA_TOKEN env vars only before setup is completed without auto-writing", () => {
    process.env.HA_URL = "http://192.168.1.99:8123";
    process.env.HA_TOKEN = "legacy-token-abcd";

    const beforeSetup = getAdminConfig();
    expect(beforeSetup.legacyEnvDetected).toEqual({
      haUrl: "http://192.168.1.99:8123",
      hasHaToken: true,
    });
    expect(getSecret("ha_token")).toBeNull();

    saveSettings({ setup: { completed: true } });
    const afterSetup = getAdminConfig();
    expect(afterSetup.legacyEnvDetected).toBeNull();
  });

  it("rolls back entire transaction when an invalid URL is supplied", () => {
    saveSettings({
      branding: { appName: "Awal" },
      ha: { url: "http://192.168.1.10:8123" },
    });

    expect(() =>
      saveSettings({
        branding: { appName: "Harus Rollback" },
        ha: { url: "http://169.254.169.254/latest/meta-data" },
      })
    ).toThrow();

    expect(getPublicConfig().branding.appName).toBe("Awal");
    expect(getAdminConfig().ha.url).toBe("http://192.168.1.10:8123");
  });

  it("exports backup without secrets and imports backup while preserving existing secrets", () => {
    saveSettings({
      ha: { url: "http://192.168.1.10:8123" },
      haToken: "keep-this-token-4321",
      frigate: { enabled: true, url: "http://frigate:5000", username: "ops", defaultMode: "snapshot" },
      frigateToken: "keep-frigate-token-8765",
      branding: { appName: "Rumah Lama" },
      devices: [
        {
          id: "d1",
          kind: "switch",
          entityId: "switch.pompa",
          name: "Pompa Air",
          meta: {},
          sortOrder: 0,
          enabled: true,
        },
      ],
    });

    const backup = exportBackup();
    expect(backup.schemaVersion).toBe(1);
    expect(JSON.stringify(backup)).not.toContain("keep-this-token-4321");
    expect(JSON.stringify(backup)).not.toContain("keep-frigate-token-8765");
    expect(JSON.stringify(backup)).not.toContain("4321");

    importBackup(
      {
        ...backup,
        branding: { appName: "Rumah Baru" },
        devices: [
          {
            id: "d2",
            kind: "light",
            entityId: "light.taman",
            name: "Taman",
            meta: {},
            sortOrder: 0,
            enabled: true,
          },
        ],
      },
      "127.0.0.1"
    );

    expect(getPublicConfig().branding.appName).toBe("Rumah Baru");
    expect(getPublicConfig().devices.map((d) => d.entityId)).toEqual(["light.taman"]);
    expect(getSecret("ha_token")).toBe("keep-this-token-4321");
    expect(getSecret("frigate_token")).toBe("keep-frigate-token-8765");
    expect(getAdminConfig().secrets.hasHaToken).toBe(true);
    expect(getAdminConfig().secrets.haTokenHint).toBe("...4321");
  });

  it("clears secrets only when explicit clear flags are passed", () => {
    saveSettings({
      ha: { url: "http://192.168.1.10:8123" },
      haToken: "secret-ha-1111",
      frigate: { enabled: true, url: "http://frigate:5000", defaultMode: "snapshot" },
      frigatePassword: "secret-frigate-password",
      frigateToken: "secret-frigate-token",
    });

    saveSettings({
      haToken: "",
      clearHaToken: false,
    });
    expect(getSecret("ha_token")).toBe("secret-ha-1111");

    saveSettings({
      clearHaToken: true,
      clearFrigateAuth: true,
    });
    expect(getSecret("ha_token")).toBeNull();
    expect(getSecret("frigate_password")).toBeNull();
    expect(getSecret("frigate_token")).toBeNull();
  });
});
