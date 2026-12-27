import { z } from "zod";

export const DEVICE_KINDS = [
  "light",
  "ac",
  "purifier",
  "camera",
  "switch",
  "sensor",
  "script",
  "network",
] as const;

export type DeviceKind = (typeof DEVICE_KINDS)[number];

export const CAMERA_SOURCES = ["auto", "ha", "frigate"] as const;
export type CameraSource = (typeof CAMERA_SOURCES)[number];

export const CAMERA_STREAM_MODES = ["snapshot", "mjpeg"] as const;
export type CameraStreamMode = (typeof CAMERA_STREAM_MODES)[number];

export interface CameraMeta {
  source: CameraSource;
  frigateCamera?: string;
  defaultMode: CameraStreamMode;
  showOnHome: boolean;
}

export interface DeviceItem {
  id: string;
  kind: DeviceKind;
  entityId: string;
  name: string;
  icon?: string | null;
  area?: string | null;
  meta: Record<string, unknown>;
  sortOrder: number;
  enabled: boolean;
}

export const ENTITY_SLOT_KEYS = [
  "person",
  "humidity",
  "power",
  "energy_today",
  "security",
  "calendar",
  "wan_download",
  "wan_upload",
  "wifi_devices",
  "mikrotik_ping",
  "prayer_subuh",
  "prayer_dzuhur",
  "prayer_ashar",
  "prayer_maghrib",
  "prayer_isya",
] as const;

export type EntitySlotKey = (typeof ENTITY_SLOT_KEYS)[number];

export interface EntitySlot {
  slotKey: EntitySlotKey;
  entityId: string;
  label?: string | null;
  meta: Record<string, unknown>;
}

export interface LocationConfig {
  bmkgAdm4: string;
  bmkgLabel?: string;
  prayerCityId: string;
  prayerCityLabel?: string;
  fallbackLat: number;
  fallbackLon: number;
  rainAlertArea: string;
  timezone: string;
}

export interface EnergyConfig {
  capacityVa: number;
  tariffPerKwh: number;
}

export interface BrandingConfig {
  appName: string;
  subtitle?: string;
}

export interface ModuleVisibility {
  prayer: boolean;
  mikrotik: boolean;
  power: boolean;
  airQuality: boolean;
  security: boolean;
  calendar: boolean;
  frigateEvents: boolean;
}

export interface SetupState {
  completed: boolean;
  completedAt?: string;
  version: number;
}

export interface HaConfig {
  url: string;
}

export interface FrigateConfig {
  enabled: boolean;
  url: string;
  username?: string;
  defaultMode: CameraStreamMode;
}

export interface PublicAppConfig {
  setup: SetupState;
  haConfigured: boolean;
  frigateConfigured: boolean;
  frigateDefaultMode: CameraStreamMode;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
}

export interface LegacyEnvDetected {
  haUrl?: string;
  hasHaToken: boolean;
}

export interface AdminAppConfig {
  setup: SetupState;
  ha: HaConfig;
  frigate: FrigateConfig;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
  secrets: {
    hasHaToken: boolean;
    haTokenHint: string | null;
    hasFrigatePassword: boolean;
    hasFrigateToken: boolean;
  };
  legacyEnvDetected: LegacyEnvDetected | null;
}

export interface DiscoveredEntity {
  entity_id: string;
  domain: string;
  friendly_name: string;
  state: string;
  device_class?: string;
  unit_of_measurement?: string;
}

export interface FrigateEvent {
  id: string;
  camera: string;
  label: string;
  topScore: number | null;
  startTime: number;
  endTime: number | null;
  hasClip: boolean;
  hasSnapshot: boolean;
  thumbnailUrl: string;
  snapshotUrl: string;
  clipUrl: string | null;
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  branding: BrandingConfig;
  location: LocationConfig;
  energy: EnergyConfig;
  modules: ModuleVisibility;
  devices: DeviceItem[];
  slots: Partial<Record<EntitySlotKey, EntitySlot>>;
  frigate: FrigateConfig;
  ha: HaConfig;
}

export interface AuditLogEntry {
  id: number;
  action: string;
  summary: string;
  clientIp: string;
  createdAt: string;
}

// Default template values for Le Reve
export const DEFAULT_SETUP: SetupState = {
  completed: false,
  version: 1,
};

export const DEFAULT_HA: HaConfig = {
  url: "",
};

export const DEFAULT_FRIGATE: FrigateConfig = {
  enabled: false,
  url: "",
  defaultMode: "snapshot",
};

export const DEFAULT_BRANDING: BrandingConfig = {
  appName: "Le Rêve",
};

export const DEFAULT_LOCATION: LocationConfig = {
  bmkgAdm4: "32.16.01.2001",
  bmkgLabel: "",
  prayerCityId: "1203",
  prayerCityLabel: "Kabupaten Bekasi",
  fallbackLat: -6.24,
  fallbackLon: 107.12,
  rainAlertArea: "Area luar",
  timezone: "Asia/Jakarta",
};

export const DEFAULT_ENERGY: EnergyConfig = {
  capacityVa: 2200,
  tariffPerKwh: 1444.7,
};

export const DEFAULT_MODULES: ModuleVisibility = {
  prayer: true,
  mikrotik: true,
  power: true,
  airQuality: true,
  security: true,
  calendar: true,
  frigateEvents: true,
};

// Zod schemas (Zod v4 compatible)
export const bmkgAdm4Schema = z
  .string()
  .trim()
  .regex(/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/, {
    message: "Format kode BMKG adm4 harus NN.NN.NN.NNNN",
  });

export const prayerCityIdSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}$/, {
    message: "ID kota jadwal sholat hanya boleh berisi angka",
  });

export const entityIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/, {
    message: "Format entity_id harus domain.nama_entity (huruf kecil, angka, underscore)",
  });

export const deviceKindSchema = z.enum(DEVICE_KINDS);
export const cameraSourceSchema = z.enum(CAMERA_SOURCES);
export const cameraStreamModeSchema = z.enum(CAMERA_STREAM_MODES);
export const entitySlotKeySchema = z.enum(ENTITY_SLOT_KEYS);

export const cameraMetaSchema = z.object({
  source: cameraSourceSchema.default("auto"),
  frigateCamera: z.string().trim().max(120).optional(),
  defaultMode: cameraStreamModeSchema.default("snapshot"),
  showOnHome: z.boolean().default(true),
});

export const deviceItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  kind: deviceKindSchema,
  entityId: entityIdSchema,
  name: z.string().trim().min(1).max(120),
  icon: z.string().trim().max(64).nullable().optional(),
  area: z.string().trim().max(120).nullable().optional(),
  meta: z.record(z.string(), z.unknown()).default({}),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  enabled: z.boolean().default(true),
});

export const entitySlotSchema = z.object({
  slotKey: entitySlotKeySchema,
  entityId: entityIdSchema,
  label: z.string().trim().max(120).nullable().optional(),
  meta: z.record(z.string(), z.unknown()).default({}),
});

export const entitySlotsMapSchema = z
  .partialRecord(entitySlotKeySchema, entitySlotSchema)
  .superRefine((slots, ctx) => {
    for (const [key, value] of Object.entries(slots)) {
      if (value && value.slotKey !== key) {
        ctx.addIssue({
          code: "custom",
          message: `slotKey '${value.slotKey}' tidak cocok dengan key '${key}'`,
          path: [key, "slotKey"],
        });
      }
    }
  });

export const entitySlotsUpdateSchema = z
  .partialRecord(entitySlotKeySchema, entitySlotSchema.nullable())
  .superRefine((slots, ctx) => {
    for (const [key, value] of Object.entries(slots)) {
      if (value && value.slotKey !== key) {
        ctx.addIssue({
          code: "custom",
          message: `slotKey '${value.slotKey}' tidak cocok dengan key '${key}'`,
          path: [key, "slotKey"],
        });
      }
    }
  });

export const haConfigSchema = z.object({
  url: z.string().trim().max(500),
});

export const frigateConfigSchema = z.object({
  enabled: z.boolean(),
  url: z.string().trim().max(500),
  username: z.string().trim().max(120).optional(),
  defaultMode: cameraStreamModeSchema,
});

export const locationConfigSchema = z.object({
  bmkgAdm4: bmkgAdm4Schema,
  bmkgLabel: z.string().trim().max(160).optional(),
  prayerCityId: prayerCityIdSchema,
  prayerCityLabel: z.string().trim().max(160).optional(),
  fallbackLat: z.number().finite().min(-90).max(90),
  fallbackLon: z.number().finite().min(-180).max(180),
  rainAlertArea: z.string().trim().min(1).max(80),
  timezone: z.string().trim().min(1).max(80),
});

export const energyConfigSchema = z.object({
  capacityVa: z.number().finite().positive().max(1_000_000),
  tariffPerKwh: z.number().finite().positive().max(1_000_000),
});

export const brandingConfigSchema = z.object({
  appName: z.string().trim().min(1).max(60),
  subtitle: z.string().trim().max(80).optional(),
});

export const moduleVisibilitySchema = z.object({
  prayer: z.boolean(),
  mikrotik: z.boolean(),
  power: z.boolean(),
  airQuality: z.boolean(),
  security: z.boolean(),
  calendar: z.boolean(),
  frigateEvents: z.boolean(),
});

export const setupStateSchema = z.object({
  completed: z.boolean(),
  completedAt: z.string().trim().min(1).optional(),
  version: z.number().int().positive().default(1),
});

export const settingsUpdatePayloadSchema = z.object({
  setup: setupStateSchema.partial().optional(),
  ha: haConfigSchema.optional(),
  haToken: z.string().max(4096).optional(),
  clearHaToken: z.boolean().optional(),
  frigate: frigateConfigSchema.optional(),
  frigatePassword: z.string().max(1024).optional(),
  frigateToken: z.string().max(4096).optional(),
  clearFrigateAuth: z.boolean().optional(),
  branding: brandingConfigSchema.optional(),
  location: locationConfigSchema.optional(),
  energy: energyConfigSchema.optional(),
  modules: moduleVisibilitySchema.optional(),
  devices: z.array(deviceItemSchema).max(500).optional(),
  slots: entitySlotsUpdateSchema.optional(),
});

export type SettingsUpdatePayload = z.infer<typeof settingsUpdatePayloadSchema>;

export const backupPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string().trim().min(1),
  branding: brandingConfigSchema,
  location: locationConfigSchema,
  energy: energyConfigSchema,
  modules: moduleVisibilitySchema,
  devices: z.array(deviceItemSchema).max(500),
  slots: entitySlotsMapSchema,
  frigate: frigateConfigSchema,
  ha: haConfigSchema,
});
