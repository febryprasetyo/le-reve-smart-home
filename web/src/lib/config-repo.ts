import {
  DEFAULT_BRANDING,
  DEFAULT_ENERGY,
  DEFAULT_FRIGATE,
  DEFAULT_HA,
  DEFAULT_LOCATION,
  DEFAULT_MODULES,
  DEFAULT_SETUP,
  backupPayloadSchema,
  settingsUpdatePayloadSchema,
  type AdminAppConfig,
  type AuditLogEntry,
  type BackupPayload,
  type BrandingConfig,
  type CameraStreamMode,
  type DeviceItem,
  type DeviceKind,
  type EnergyConfig,
  type EntitySlot,
  type EntitySlotKey,
  type FrigateConfig,
  type HaConfig,
  type LegacyEnvDetected,
  type LocationConfig,
  type ModuleVisibility,
  type PublicAppConfig,
  type SettingsUpdatePayload,
  type SetupState,
} from "./config-schema";
import { decryptSecret, encryptSecret, tokenHint } from "./crypto-secrets";
import { getDb, withTransaction } from "./db";
import { companionEntityIds } from "./purifier";
import { validateUpstreamUrl } from "./url-guard";

export type SecretKey = "ha_token" | "frigate_password" | "frigate_token";

type AppConfigKey = "setup" | "ha" | "frigate" | "branding" | "location" | "energy" | "modules";

interface AppConfigRow {
  key: string;
  value_json: string;
}

interface SecretRow {
  key: string;
  ciphertext: string;
  iv: string;
  auth_tag: string;
}

interface DeviceRow {
  id: string;
  kind: DeviceKind;
  entity_id: string;
  name: string;
  icon: string | null;
  area: string | null;
  meta_json: string;
  sort_order: number;
  enabled: number;
}

interface EntitySlotRow {
  slot_key: EntitySlotKey;
  entity_id: string;
  label: string | null;
  meta_json: string;
}

interface AuditRow {
  id: number;
  action: string;
  summary: string;
  client_ip: string;
  created_at: string;
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readConfigMap(): Map<string, string> {
  const rows = getDb().prepare("SELECT key, value_json FROM app_config").all() as unknown as AppConfigRow[];
  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(row.key, row.value_json);
  }
  return map;
}

function writeConfigValue(key: AppConfigKey, value: unknown, now: string): void {
  getDb()
    .prepare(
      `INSERT INTO app_config (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    )
    .run(key, JSON.stringify(value), now);
}

function writeSecretValue(key: SecretKey, plaintext: string, now: string): void {
  const encrypted = encryptSecret(plaintext);
  getDb()
    .prepare(
      `INSERT INTO secrets (key, ciphertext, iv, auth_tag, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         ciphertext = excluded.ciphertext,
         iv = excluded.iv,
         auth_tag = excluded.auth_tag,
         updated_at = excluded.updated_at`
    )
    .run(key, encrypted.ciphertext, encrypted.iv, encrypted.authTag, now);
}

function deleteSecretValue(key: SecretKey): void {
  getDb().prepare("DELETE FROM secrets WHERE key = ?").run(key);
}

function insertAuditLog(action: string, summary: string, clientIp: string, now: string): void {
  getDb()
    .prepare(
      "INSERT INTO settings_audit (action, summary, client_ip, created_at) VALUES (?, ?, ?, ?)"
    )
    .run(action, summary, clientIp, now);
}

function mapDeviceRow(row: DeviceRow): DeviceItem {
  return {
    id: row.id,
    kind: row.kind,
    entityId: row.entity_id,
    name: row.name,
    icon: row.icon,
    area: row.area,
    meta: safeParseJson<Record<string, unknown>>(row.meta_json, {}),
    sortOrder: row.sort_order,
    enabled: row.enabled === 1,
  };
}

function readDevices(onlyEnabled: boolean): DeviceItem[] {
  const sql = onlyEnabled
    ? `SELECT id, kind, entity_id, name, icon, area, meta_json, sort_order, enabled
       FROM devices
       WHERE enabled = 1
       ORDER BY sort_order ASC, name ASC`
    : `SELECT id, kind, entity_id, name, icon, area, meta_json, sort_order, enabled
       FROM devices
       ORDER BY sort_order ASC, name ASC`;
  const rows = getDb().prepare(sql).all() as unknown as DeviceRow[];
  return rows.map(mapDeviceRow);
}

function readSlots(): Partial<Record<EntitySlotKey, EntitySlot>> {
  const rows = getDb()
    .prepare("SELECT slot_key, entity_id, label, meta_json FROM entity_slots")
    .all() as unknown as EntitySlotRow[];
  const out: Partial<Record<EntitySlotKey, EntitySlot>> = {};
  for (const row of rows) {
    out[row.slot_key] = {
      slotKey: row.slot_key,
      entityId: row.entity_id,
      label: row.label,
      meta: safeParseJson<Record<string, unknown>>(row.meta_json, {}),
    };
  }
  return out;
}

function replaceAllDevices(devices: DeviceItem[], now: string): void {
  const db = getDb();
  db.prepare("DELETE FROM devices").run();
  const stmt = db.prepare(
    `INSERT INTO devices (
       id, kind, entity_id, name, icon, area, meta_json, sort_order, enabled, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const device of devices) {
    stmt.run(
      device.id,
      device.kind,
      device.entityId,
      device.name,
      device.icon ?? null,
      device.area ?? null,
      JSON.stringify(device.meta ?? {}),
      device.sortOrder,
      device.enabled ? 1 : 0,
      now,
      now
    );
  }
}

function replaceAllSlots(slots: Partial<Record<EntitySlotKey, EntitySlot>>, now: string): void {
  const db = getDb();
  db.prepare("DELETE FROM entity_slots").run();
  const stmt = db.prepare(
    `INSERT INTO entity_slots (slot_key, entity_id, label, meta_json, updated_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  for (const [slotKey, slot] of Object.entries(slots)) {
    if (!slot) continue;
    stmt.run(
      slotKey,
      slot.entityId,
      slot.label ?? null,
      JSON.stringify(slot.meta ?? {}),
      now
    );
  }
}

function upsertSlots(slots: Partial<Record<EntitySlotKey, EntitySlot | null>>, now: string): void {
  const db = getDb();
  const deleteStmt = db.prepare("DELETE FROM entity_slots WHERE slot_key = ?");
  const upsertStmt = db.prepare(
    `INSERT INTO entity_slots (slot_key, entity_id, label, meta_json, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(slot_key) DO UPDATE SET
       entity_id = excluded.entity_id,
       label = excluded.label,
       meta_json = excluded.meta_json,
       updated_at = excluded.updated_at`
  );
  for (const [slotKey, slot] of Object.entries(slots)) {
    if (slot === undefined) continue;
    if (slot === null) {
      deleteStmt.run(slotKey);
      continue;
    }
    upsertStmt.run(
      slotKey,
      slot.entityId,
      slot.label ?? null,
      JSON.stringify(slot.meta ?? {}),
      now
    );
  }
}

function resolveValidatedOptionalUrl(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return "";
  const check = validateUpstreamUrl(trimmed);
  if (!check.ok) {
    throw new Error(`${label} tidak valid: ${check.error}`);
  }
  return check.url;
}

function readHydratedConfig() {
  const map = readConfigMap();
  const setup: SetupState = {
    ...DEFAULT_SETUP,
    ...safeParseJson<Partial<SetupState>>(map.get("setup"), {}),
  };
  const ha: HaConfig = {
    ...DEFAULT_HA,
    ...safeParseJson<Partial<HaConfig>>(map.get("ha"), {}),
  };
  const frigate: FrigateConfig = {
    ...DEFAULT_FRIGATE,
    ...safeParseJson<Partial<FrigateConfig>>(map.get("frigate"), {}),
  };
  const branding: BrandingConfig = {
    ...DEFAULT_BRANDING,
    ...safeParseJson<Partial<BrandingConfig>>(map.get("branding"), {}),
  };
  const location: LocationConfig = {
    ...DEFAULT_LOCATION,
    ...safeParseJson<Partial<LocationConfig>>(map.get("location"), {}),
  };
  const energy: EnergyConfig = {
    ...DEFAULT_ENERGY,
    ...safeParseJson<Partial<EnergyConfig>>(map.get("energy"), {}),
  };
  const modules: ModuleVisibility = {
    ...DEFAULT_MODULES,
    ...safeParseJson<Partial<ModuleVisibility>>(map.get("modules"), {}),
  };

  return { setup, ha, frigate, branding, location, energy, modules };
}

function detectLegacyEnv(setupCompleted: boolean): LegacyEnvDetected | null {
  if (setupCompleted) return null;
  const haUrl = process.env.HA_URL?.trim();
  const hasHaToken = Boolean(process.env.HA_TOKEN?.trim());
  if (!haUrl && !hasHaToken) return null;
  return {
    ...(haUrl ? { haUrl } : {}),
    hasHaToken,
  };
}

export function getSecret(key: SecretKey): string | null {
  const row = getDb()
    .prepare("SELECT key, ciphertext, iv, auth_tag FROM secrets WHERE key = ?")
    .get(key) as unknown as SecretRow | undefined;
  if (!row) return null;
  return decryptSecret({
    ciphertext: row.ciphertext,
    iv: row.iv,
    authTag: row.auth_tag,
  });
}

export function isSetupCompleted(): boolean {
  const row = getDb()
    .prepare("SELECT value_json FROM app_config WHERE key = ?")
    .get("setup") as { value_json: string } | undefined;
  const setup = safeParseJson<Partial<SetupState>>(row?.value_json, {});
  return setup.completed === true;
}

export function getHaConnectionConfig(): { url: string; token: string } | null {
  const { ha } = readHydratedConfig();
  const token = getSecret("ha_token");
  if (!ha.url || !token) return null;
  return { url: ha.url, token };
}

export function getFrigateConnectionConfig(): {
  enabled: boolean;
  url: string;
  username?: string;
  password?: string;
  token?: string;
  defaultMode: CameraStreamMode;
} | null {
  const { frigate } = readHydratedConfig();
  if (!frigate.enabled || !frigate.url) return null;
  const password = getSecret("frigate_password") ?? undefined;
  const token = getSecret("frigate_token") ?? undefined;
  return {
    enabled: frigate.enabled,
    url: frigate.url,
    username: frigate.username || undefined,
    password,
    token,
    defaultMode: frigate.defaultMode,
  };
}

export function getPublicConfig(): PublicAppConfig {
  const config = readHydratedConfig();
  const haToken = getSecret("ha_token");
  return {
    setup: config.setup,
    haConfigured: Boolean(config.ha.url && haToken),
    frigateConfigured: Boolean(config.frigate.enabled && config.frigate.url),
    frigateDefaultMode: config.frigate.defaultMode,
    branding: config.branding,
    location: config.location,
    energy: config.energy,
    modules: config.modules,
    devices: readDevices(true),
    slots: readSlots(),
  };
}

export function getAdminConfig(): AdminAppConfig {
  const config = readHydratedConfig();
  // Returning false/null when decryption fails tells the admin UI to re-enter the secret.
  const haToken = getSecret("ha_token");
  const frigatePassword = getSecret("frigate_password");
  const frigateToken = getSecret("frigate_token");

  return {
    setup: config.setup,
    ha: config.ha,
    frigate: config.frigate,
    branding: config.branding,
    location: config.location,
    energy: config.energy,
    modules: config.modules,
    devices: readDevices(false),
    slots: readSlots(),
    secrets: {
      hasHaToken: Boolean(haToken),
      haTokenHint: tokenHint(haToken),
      hasFrigatePassword: Boolean(frigatePassword),
      hasFrigateToken: Boolean(frigateToken),
    },
    legacyEnvDetected: detectLegacyEnv(config.setup.completed),
  };
}

export function saveSettings(input: SettingsUpdatePayload, clientIp = "lokal"): AdminAppConfig {
  const parsed = settingsUpdatePayloadSchema.parse(input);
  const db = getDb();
  const now = new Date().toISOString();
  const changed: string[] = [];

  withTransaction(db, () => {
    const current = readHydratedConfig();

    if (parsed.ha !== undefined) {
      const normalizedUrl = resolveValidatedOptionalUrl(parsed.ha.url, "URL Home Assistant");
      writeConfigValue("ha", { url: normalizedUrl }, now);
      changed.push("ha");
    }

    if (parsed.clearHaToken) {
      deleteSecretValue("ha_token");
      changed.push("clear_ha_token");
    } else if (parsed.haToken && parsed.haToken.trim().length > 0) {
      writeSecretValue("ha_token", parsed.haToken.trim(), now);
      changed.push("ha_token");
    }

    if (parsed.frigate !== undefined) {
      const normalizedUrl = resolveValidatedOptionalUrl(parsed.frigate.url, "URL Frigate");
      const nextFrigate: FrigateConfig = {
        enabled: parsed.frigate.enabled,
        url: normalizedUrl,
        ...(parsed.frigate.username ? { username: parsed.frigate.username } : {}),
        defaultMode: parsed.frigate.defaultMode,
      };
      writeConfigValue("frigate", nextFrigate, now);
      changed.push("frigate");
    }

    if (parsed.clearFrigateAuth) {
      deleteSecretValue("frigate_password");
      deleteSecretValue("frigate_token");
      changed.push("clear_frigate_auth");
    } else {
      if (parsed.frigatePassword && parsed.frigatePassword.trim().length > 0) {
        writeSecretValue("frigate_password", parsed.frigatePassword, now);
        changed.push("frigate_password");
      }
      if (parsed.frigateToken && parsed.frigateToken.trim().length > 0) {
        writeSecretValue("frigate_token", parsed.frigateToken.trim(), now);
        changed.push("frigate_token");
      }
    }

    if (parsed.branding !== undefined) {
      writeConfigValue("branding", parsed.branding, now);
      changed.push("branding");
    }

    if (parsed.location !== undefined) {
      writeConfigValue("location", parsed.location, now);
      changed.push("location");
    }

    if (parsed.energy !== undefined) {
      writeConfigValue("energy", parsed.energy, now);
      changed.push("energy");
    }

    if (parsed.modules !== undefined) {
      writeConfigValue("modules", parsed.modules, now);
      changed.push("modules");
    }

    if (parsed.devices !== undefined) {
      replaceAllDevices(parsed.devices, now);
      changed.push(`devices(${parsed.devices.length})`);
    }

    if (parsed.slots !== undefined) {
      upsertSlots(parsed.slots, now);
      changed.push("slots");
    }

    if (parsed.setup !== undefined) {
      const completed = parsed.setup.completed ?? current.setup.completed;
      const nextSetup: SetupState = {
        completed,
        version: parsed.setup.version ?? current.setup.version ?? 1,
        ...(completed
          ? { completedAt: parsed.setup.completedAt ?? current.setup.completedAt ?? now }
          : {}),
      };
      writeConfigValue("setup", nextSetup, now);
      changed.push("setup");
    }

    const summary =
      changed.length > 0
        ? `Memperbarui konfigurasi: ${changed.join(", ")}`
        : "Menyimpan konfigurasi tanpa perubahan bidang";
    insertAuditLog("save_settings", summary, clientIp, now);
  });

  return getAdminConfig();
}

export function getAllowedEntityIds(): string[] {
  const db = getDb();
  const slotRows = db
    .prepare("SELECT entity_id FROM entity_slots")
    .all() as Array<{ entity_id: string }>;

  const ids = new Set<string>();
  for (const device of readDevices(true)) {
    ids.add(device.entityId);
    for (const id of companionEntityIds(device)) ids.add(id);
  }
  for (const row of slotRows) ids.add(row.entity_id);
  return [...ids];
}

export function getDeviceByEntityId(entityId: string): DeviceItem | null {
  const row = getDb()
    .prepare(
      `SELECT id, kind, entity_id, name, icon, area, meta_json, sort_order, enabled
       FROM devices
       WHERE entity_id = ? AND enabled = 1
       ORDER BY sort_order ASC
       LIMIT 1`
    )
    .get(entityId) as unknown as DeviceRow | undefined;
  return row ? mapDeviceRow(row) : null;
}

/** Perangkat purifier aktif yang memakai entity ini sebagai kontrol pendamping (timer, UV, kunci anak). */
export function getDeviceByCompanionId(entityId: string): DeviceItem | null {
  return readDevices(true).find((device) => companionEntityIds(device).includes(entityId)) ?? null;
}

export function exportBackup(): BackupPayload {
  const config = readHydratedConfig();
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    branding: config.branding,
    location: config.location,
    energy: config.energy,
    modules: config.modules,
    devices: readDevices(false),
    slots: readSlots(),
    frigate: {
      enabled: config.frigate.enabled,
      url: config.frigate.url,
      ...(config.frigate.username ? { username: config.frigate.username } : {}),
      defaultMode: config.frigate.defaultMode,
    },
    ha: { url: config.ha.url },
  };
}

export function importBackup(input: BackupPayload, clientIp = "lokal"): AdminAppConfig {
  const parsed = backupPayloadSchema.parse(input);
  const db = getDb();
  const now = new Date().toISOString();

  withTransaction(db, () => {
    const normalizedHaUrl = resolveValidatedOptionalUrl(parsed.ha.url, "URL Home Assistant");
    const normalizedFrigateUrl = resolveValidatedOptionalUrl(parsed.frigate.url, "URL Frigate");

    writeConfigValue("ha", { url: normalizedHaUrl }, now);
    writeConfigValue(
      "frigate",
      {
        enabled: parsed.frigate.enabled,
        url: normalizedFrigateUrl,
        ...(parsed.frigate.username ? { username: parsed.frigate.username } : {}),
        defaultMode: parsed.frigate.defaultMode,
      },
      now
    );
    writeConfigValue("branding", parsed.branding, now);
    writeConfigValue("location", parsed.location, now);
    writeConfigValue("energy", parsed.energy, now);
    writeConfigValue("modules", parsed.modules, now);
    replaceAllDevices(parsed.devices, now);
    replaceAllSlots(parsed.slots as Partial<Record<EntitySlotKey, EntitySlot>>, now);

    // Intentionally leaves `secrets` table untouched so existing encrypted tokens stay intact.
    insertAuditLog(
      "import_backup",
      `Memulihkan backup v${parsed.schemaVersion} (${parsed.devices.length} perangkat)`,
      clientIp,
      now
    );
  });

  return getAdminConfig();
}

export function listAuditLogs(limit = 20): AuditLogEntry[] {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const rows = getDb()
    .prepare(
      `SELECT id, action, summary, client_ip, created_at
       FROM settings_audit
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit) as unknown as AuditRow[];

  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    summary: row.summary,
    clientIp: row.client_ip,
    createdAt: row.created_at,
  }));
}
