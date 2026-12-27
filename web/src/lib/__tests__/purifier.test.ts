import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/services/[domain]/[service]/route";
import { getAllowedEntityIds, getPublicConfig, saveSettings } from "../config-repo";
import type { DeviceItem } from "../config-schema";
import { closeDb, getDb } from "../db";
import { activeMode, detectPurifierMeta, homePurifier, purifierModes, readPurifierMeta } from "../purifier";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn().mockResolvedValue(undefined),
}));

const FAN = "fan.gg_1";
const META = {
  airQualityEntity: "sensor.gg_1_air_quality",
  filterEntity: "sensor.gg_1_filter_utilization",
  timerEntity: "select.gg_1_countdown",
  uvEntity: "switch.gg_1_uv_sterilization",
  childLockEntity: "switch.gg_1_child_lock_2",
};
const RESET = "switch.gg_1_filter_cartridge_reset";

function purifier(patch: Partial<DeviceItem> = {}): DeviceItem {
  return { id: "p1", kind: "purifier", entityId: FAN, name: "Purifier", meta: META, sortOrder: 0, enabled: true, ...patch };
}

describe("purifier helpers", () => {
  it("maps the five 20% steps to the person's mode order", () => {
    expect(purifierModes(20)).toEqual([
      { label: "Sleep", percentage: 20 },
      { label: "Low", percentage: 40 },
      { label: "Medium", percentage: 60 },
      { label: "High", percentage: 80 },
      { label: "Auto", percentage: 100 },
    ]);
    expect(activeMode(purifierModes(20), 60)?.label).toBe("Medium");
    expect(activeMode(purifierModes(20), 0)).toBeNull();
    expect(activeMode(purifierModes(20), undefined)).toBeNull();
  });

  it("does not claim the five mode names for a fan with other speeds", () => {
    expect(purifierModes(100 / 3).map((m) => m.label)).toEqual(["Low", "Medium", "High"]);
    expect(purifierModes(undefined).map((m) => m.percentage)).toEqual([33, 67, 100]);
    expect(purifierModes(25).map((m) => m.label)).toEqual(["1", "2", "3", "4"]);
  });

  it("finds companion entities of the same device and never the filter reset", () => {
    const ids = [...Object.values(META), RESET, "sensor.gg_1_temperature", "sensor.gg_10_air_quality"];
    expect(detectPurifierMeta(FAN, ids)).toEqual(META);
    expect(detectPurifierMeta("fan.lain", ids)).toEqual({});
  });

  it("replaces the power card by default, unless switched off", () => {
    expect(homePurifier([])).toBeNull();
    expect(homePurifier([purifier({ enabled: false })])).toBeNull();
    expect(homePurifier([purifier()])?.replacesPower).toBe(true);
    expect(homePurifier([purifier({ meta: { ...META, replacePowerCard: false } })])?.replacesPower).toBe(false);
  });

  it("ignores companion entities from the wrong domain", () => {
    expect(readPurifierMeta({ uvEntity: "light.teras", timerEntity: 3, filterEntity: " sensor.f " })).toEqual({ filterEntity: "sensor.f" });
  });
});

describe("purifier in database and service route", () => {
  let dir: string;
  const prev = { db: process.env.LE_REVE_DB_PATH, secret: process.env.AUTH_SECRET };
  const fetchMock = vi.fn();

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "le-reve-purifier-"));
    process.env.LE_REVE_DB_PATH = path.join(dir, "le-reve.db");
    process.env.AUTH_SECRET = "s".repeat(48);
    closeDb();
    fetchMock.mockReset().mockImplementation(async () => new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    closeDb();
    vi.unstubAllGlobals();
    if (prev.db === undefined) delete process.env.LE_REVE_DB_PATH;
    else process.env.LE_REVE_DB_PATH = prev.db;
    if (prev.secret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev.secret;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function setup(device = purifier()) {
    saveSettings({ setup: { completed: true }, ha: { url: "http://192.168.1.5:8123" }, haToken: "token-uji", devices: [device] });
  }

  function call(domain: string, service: string, body: Record<string, unknown>) {
    const req = new NextRequest(`http://localhost/api/services/${domain}/${service}`, { method: "POST", body: JSON.stringify(body) });
    return POST(req, { params: Promise.resolve({ domain, service }) });
  }

  it("keeps existing devices when upgrading a version 1 database", () => {
    const file = process.env.LE_REVE_DB_PATH!;
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE devices (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('light', 'ac', 'camera', 'switch', 'sensor', 'script', 'network')),
      entity_id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT, area TEXT, meta_json TEXT NOT NULL DEFAULT '{}',
      sort_order INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE app_config (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE secrets (key TEXT PRIMARY KEY, ciphertext TEXT NOT NULL, iv TEXT NOT NULL, auth_tag TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE entity_slots (slot_key TEXT PRIMARY KEY, entity_id TEXT NOT NULL, label TEXT, meta_json TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL);
      CREATE TABLE settings_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, summary TEXT NOT NULL, client_ip TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO devices VALUES ('l1','light','light.teras','Teras',NULL,'Depan','{"a":1}',4,0,'t1','t2');
      PRAGMA user_version = 1;`);
    old.close();

    const rows = getDb().prepare("SELECT * FROM devices").all().map((r) => ({ ...r }));
    expect(rows).toEqual([
      { id: "l1", kind: "light", entity_id: "light.teras", name: "Teras", icon: null, area: "Depan", meta_json: '{"a":1}', sort_order: 4, enabled: 0, created_at: "t1", updated_at: "t2" },
    ]);
    saveSettings({ devices: [purifier()] });
    expect(getPublicConfig().devices[0]).toMatchObject({ kind: "purifier", entityId: FAN });
    const indexes = getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_devices%'").all();
    expect(indexes).toHaveLength(2);
  });

  it("exposes companion states only while the device is enabled", () => {
    setup();
    expect(new Set(getAllowedEntityIds())).toEqual(new Set([FAN, ...Object.values(META)]));
    setup(purifier({ enabled: false }));
    expect(getAllowedEntityIds()).toEqual([]);
  });

  it("forwards fan, timer, UV and child lock commands", async () => {
    setup();
    expect((await call("fan", "set_percentage", { entity_id: FAN, percentage: 40 })).status).toBe(200);
    expect((await call("fan", "turn_off", { entity_id: FAN })).status).toBe(200);
    expect((await call("select", "select_option", { entity_id: META.timerEntity, option: "2h" })).status).toBe(200);
    expect((await call("switch", "turn_on", { entity_id: META.uvEntity })).status).toBe(200);
    expect((await call("switch", "turn_off", { entity_id: META.childLockEntity })).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(String(fetchMock.mock.calls[0][0])).toBe("http://192.168.1.5:8123/api/services/fan/set_percentage");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ entity_id: FAN, percentage: 40 });
  });

  it("refuses the filter reset, unknown services and disabled devices", async () => {
    setup();
    expect((await call("switch", "turn_on", { entity_id: RESET })).status).toBe(400);
    expect((await call("fan", "set_direction", { entity_id: FAN })).status).toBe(403);
    expect((await call("fan", "turn_on", { entity_id: "fan.lain" })).status).toBe(400);
    setup(purifier({ enabled: false }));
    expect((await call("switch", "turn_on", { entity_id: META.uvEntity })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
