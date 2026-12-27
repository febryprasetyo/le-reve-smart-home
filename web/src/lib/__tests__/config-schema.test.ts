import { describe, expect, it } from "vitest";
import {
  DEFAULT_BRANDING,
  DEFAULT_ENERGY,
  DEFAULT_LOCATION,
  DEFAULT_MODULES,
  DEFAULT_SETUP,
  backupPayloadSchema,
  bmkgAdm4Schema,
  cameraMetaSchema,
  deviceItemSchema,
  deviceKindSchema,
  entityIdSchema,
  entitySlotSchema,
  prayerCityIdSchema,
  settingsUpdatePayloadSchema,
} from "../config-schema";

describe("config-schema", () => {
  it("validates BMKG adm4 codes strictly", () => {
    expect(bmkgAdm4Schema.safeParse("32.16.01.2001").success).toBe(true);
    expect(bmkgAdm4Schema.safeParse("31.71.01.1001").success).toBe(true);
    expect(bmkgAdm4Schema.safeParse("3216012001").success).toBe(false);
    expect(bmkgAdm4Schema.safeParse("32.16.1.2001").success).toBe(false);
    expect(bmkgAdm4Schema.safeParse("ab.16.01.2001").success).toBe(false);
    expect(bmkgAdm4Schema.safeParse("").success).toBe(false);
  });

  it("validates prayer city IDs", () => {
    expect(prayerCityIdSchema.safeParse("1203").success).toBe(true);
    expect(prayerCityIdSchema.safeParse("1301").success).toBe(true);
    expect(prayerCityIdSchema.safeParse("").success).toBe(false);
    expect(prayerCityIdSchema.safeParse("bekasi").success).toBe(false);
    expect(prayerCityIdSchema.safeParse("1203;DROP TABLE").success).toBe(false);
  });

  it("validates Home Assistant entity IDs", () => {
    expect(entityIdSchema.safeParse("light.teras").success).toBe(true);
    expect(entityIdSchema.safeParse("binary_sensor.ping_mikrotik").success).toBe(true);
    expect(entityIdSchema.safeParse("sensor.watt_meter_power").success).toBe(true);
    expect(entityIdSchema.safeParse("camera.carport_1").success).toBe(true);
    expect(entityIdSchema.safeParse("Light.Teras").success).toBe(false);
    expect(entityIdSchema.safeParse("light").success).toBe(false);
    expect(entityIdSchema.safeParse("light.").success).toBe(false);
    expect(entityIdSchema.safeParse(".teras").success).toBe(false);
    expect(entityIdSchema.safeParse("light.teras bad").success).toBe(false);
  });

  it("validates DeviceKind and DeviceItem", () => {
    for (const kind of ["light", "ac", "purifier", "camera", "switch", "sensor", "script", "network"]) {
      expect(deviceKindSchema.safeParse(kind).success).toBe(true);
    }
    expect(deviceKindSchema.safeParse("doorbell").success).toBe(false);

    const validDevice = {
      id: "dev-cam-1",
      kind: "camera",
      entityId: "camera.carport",
      name: "Carport",
      icon: "camera",
      area: "Luar",
      meta: { source: "auto", frigateCamera: "carport", defaultMode: "snapshot", showOnHome: true },
      sortOrder: 0,
      enabled: true,
    };
    expect(deviceItemSchema.safeParse(validDevice).success).toBe(true);
    expect(cameraMetaSchema.safeParse(validDevice.meta).success).toBe(true);

    expect(
      deviceItemSchema.safeParse({
        ...validDevice,
        entityId: "INVALID_ID",
      }).success
    ).toBe(false);
  });

  it("validates EntitySlot keys", () => {
    expect(
      entitySlotSchema.safeParse({
        slotKey: "mikrotik_ping",
        entityId: "binary_sensor.ping_mikrotik",
        label: "MikroTik",
        meta: {},
      }).success
    ).toBe(true);

    expect(
      entitySlotSchema.safeParse({
        slotKey: "unknown_slot",
        entityId: "sensor.foo",
        meta: {},
      }).success
    ).toBe(false);
  });

  it("validates BackupPayload with schemaVersion 1 and rejects wrong version", () => {
    const validBackup = {
      schemaVersion: 1,
      exportedAt: "2026-12-22T08:00:00.000Z",
      branding: DEFAULT_BRANDING,
      location: DEFAULT_LOCATION,
      energy: DEFAULT_ENERGY,
      modules: DEFAULT_MODULES,
      devices: [],
      slots: {},
      frigate: {
        enabled: false,
        url: "",
        defaultMode: "snapshot",
      },
      ha: { url: "http://192.168.1.10:8123" },
    };

    expect(backupPayloadSchema.safeParse(validBackup).success).toBe(true);
    expect(
      backupPayloadSchema.safeParse({ ...validBackup, schemaVersion: 2 }).success
    ).toBe(false);
    expect(
      backupPayloadSchema.safeParse({
        ...validBackup,
        energy: { capacityVa: -100, tariffPerKwh: 1444.7 },
      }).success
    ).toBe(false);
  });

  it("rejects invalid partial settings updates and provides Le Reve defaults", () => {
    expect(DEFAULT_BRANDING.appName).toBe("Le Rêve");
    expect(DEFAULT_SETUP.completed).toBe(false);
    expect(DEFAULT_SETUP.version).toBe(1);

    expect(
      settingsUpdatePayloadSchema.safeParse({
        branding: { appName: "Rumah Contoh" },
        energy: { capacityVa: 3500, tariffPerKwh: 1699.53 },
      }).success
    ).toBe(true);

    expect(
      settingsUpdatePayloadSchema.safeParse({
        branding: { appName: "" },
      }).success
    ).toBe(false);

    expect(
      settingsUpdatePayloadSchema.safeParse({
        location: {
          ...DEFAULT_LOCATION,
          fallbackLat: 120,
        },
      }).success
    ).toBe(false);
  });
});
