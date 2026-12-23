import { describe, expect, it } from "vitest";
import { DEFAULT_ENERGY, DEFAULT_LOCATION, DEFAULT_MODULES, type DeviceItem } from "../config-schema";
import type { HassEntity } from "../entities";
import { deriveNotices, formatAgo } from "../notices";

const NOW = Date.parse("2026-12-23T10:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const ent = (entity_id: string, state: string, h = 1): [string, HassEntity] => [
  entity_id,
  { entity_id, state, attributes: {}, last_changed: hoursAgo(h) },
];
const device = (kind: DeviceItem["kind"], entityId: string, name: string, enabled = true): DeviceItem => ({
  id: entityId, kind, entityId, name, meta: {}, sortOrder: 0, enabled,
});
const slot = <K extends string>(slotKey: K, entityId: string, meta = {}) => ({ slotKey, entityId, label: null, meta });

const config = {
  devices: [
    device("light", "light.teras", "Lampu Teras"),
    device("light", "light.dapur", "Dapur"),
    device("light", "light.gudang", "Gudang", false),
    device("network", "binary_sensor.ping_mikrotik", "Router"),
  ],
  slots: {
    person: slot("person" as const, "binary_sensor.person", { area: "Carport" }),
    power: slot("power" as const, "sensor.watt"),
    security: slot("security" as const, "alarm_control_panel.rumah"),
    mikrotik_ping: slot("mikrotik_ping" as const, "binary_sensor.ping_mikrotik"),
  },
  modules: DEFAULT_MODULES,
  energy: { ...DEFAULT_ENERGY, capacityVa: 2200 },
  location: DEFAULT_LOCATION,
};
const run = (states: [string, HassEntity][], over = {}) =>
  deriveNotices({ config: { ...config, ...over }, states: Object.fromEntries(states), rainAlert: null, now: NOW });

describe("deriveNotices", () => {
  it("diam bila rumah normal atau data belum ada", () => {
    expect(run([])).toEqual([]);
    expect(
      run([
        ent("light.teras", "on", 2),
        ent("binary_sensor.person", "off"),
        ent("sensor.watt", "1700"),
        ent("alarm_control_panel.rumah", "armed_home"),
        ent("binary_sensor.ping_mikrotik", "on"),
      ]),
    ).toEqual([]);
    expect(run([ent("sensor.watt", "unavailable"), ent("binary_sensor.ping_mikrotik", "unavailable")])).toEqual([]);
  });

  it("melaporkan lampu yang menyala lama, kecuali perangkat nonaktif", () => {
    const out = run([ent("light.teras", "on", 7), ent("light.dapur", "off", 9), ent("light.gudang", "on", 9)]);
    expect(out.map((n) => n.title)).toEqual(["Lampu Teras menyala 7 jam"]);
  });

  it("melaporkan alarm, orang, dan beban listrik", () => {
    const out = run([
      ent("alarm_control_panel.rumah", "triggered"),
      ent("binary_sensor.person", "on"),
      ent("sensor.watt", "1800"),
    ]);
    expect(out.map((n) => n.kind)).toEqual(["alarm", "person", "power"]);
    expect(out[1].title).toBe("Orang terdeteksi di Carport");
    expect(out[2].body).toContain("82%");
  });

  it("tidak menggandakan router yang terdaftar sebagai slot dan perangkat", () => {
    expect(run([ent("binary_sensor.ping_mikrotik", "off")])).toHaveLength(1);
  });

  it("menghormati modul yang dimatikan", () => {
    const modules = { ...DEFAULT_MODULES, power: false, security: false };
    expect(run([ent("sensor.watt", "2100"), ent("alarm_control_panel.rumah", "triggered")], { modules })).toEqual([]);
  });

  it("memberi id baru untuk kejadian baru", () => {
    const [a] = run([ent("binary_sensor.person", "on", 3)]);
    const [b] = run([ent("binary_sensor.person", "on", 1)]);
    expect(a.id).not.toBe(b.id);
  });

  it("melaporkan prakiraan hujan", () => {
    const rainAlert = { local: "2026-12-23 13:00:00", temp: 28, humidity: 80, windKmh: 5, windDir: "S", code: 61, desc: "Hujan Ringan" };
    const [n] = deriveNotices({ config, states: {}, rainAlert, now: NOW });
    expect(n).toMatchObject({ id: "rain-2026-12-23", title: "Waspada hujan ringan" });
    expect(n.body).toContain("13:00");
  });
});

it("formatAgo", () => {
  expect(formatAgo(NOW, NOW)).toBe("Baru saja");
  expect(formatAgo(NOW - 22 * 60_000, NOW)).toBe("22 mnt lalu");
  expect(formatAgo(NOW - 5 * 3_600_000, NOW)).toBe("5 jam lalu");
  expect(formatAgo(NOW - 50 * 3_600_000, NOW)).toBe("2 hari lalu");
});
