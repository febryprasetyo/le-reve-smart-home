import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA_VERSION = 2;

const MIGRATION_V1_SQL = `
CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS secrets (
  key TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('light', 'ac', 'camera', 'switch', 'sensor', 'script', 'network')),
  entity_id TEXT NOT NULL,
  name TEXT NOT NULL,
  icon TEXT,
  area TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_devices_kind_sort
  ON devices (kind, enabled, sort_order, name);

CREATE INDEX IF NOT EXISTS idx_devices_entity_id
  ON devices (entity_id);

CREATE TABLE IF NOT EXISTS entity_slots (
  slot_key TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  label TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  client_ip TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_settings_audit_created
  ON settings_audit (created_at DESC);
`;

// SQLite tidak bisa mengubah CHECK pada tabel yang ada, jadi tabel devices disalin ke tabel baru.
const MIGRATION_V2_SQL = `
CREATE TABLE devices_v2 (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('light', 'ac', 'purifier', 'camera', 'switch', 'sensor', 'script', 'network')),
  entity_id TEXT NOT NULL,
  name TEXT NOT NULL,
  icon TEXT,
  area TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO devices_v2 (id, kind, entity_id, name, icon, area, meta_json, sort_order, enabled, created_at, updated_at)
  SELECT id, kind, entity_id, name, icon, area, meta_json, sort_order, enabled, created_at, updated_at FROM devices;

DROP TABLE devices;
ALTER TABLE devices_v2 RENAME TO devices;

CREATE INDEX idx_devices_kind_sort
  ON devices (kind, enabled, sort_order, name);

CREATE INDEX idx_devices_entity_id
  ON devices (entity_id);
`;

let cachedDb: DatabaseSync | null = null;
let cachedPath: string | null = null;

export function getDbPath(): string {
  const configured = process.env.LE_REVE_DB_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), "data", "le-reve.db");
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback error if SQLite already rolled back the transaction
    }
    throw err;
  }
}

function initializeSchema(db: DatabaseSync): void {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA synchronous = NORMAL;");

  const row = db.prepare("PRAGMA user_version").get() as { user_version: number } | undefined;
  const currentVersion = row?.user_version ?? 0;

  if (currentVersion < SCHEMA_VERSION) {
    withTransaction(db, () => {
      const checkRow = db.prepare("PRAGMA user_version").get() as { user_version: number } | undefined;
      const version = checkRow?.user_version ?? 0;
      if (version < SCHEMA_VERSION) {
        if (version < 1) db.exec(MIGRATION_V1_SQL);
        if (version < 2) db.exec(MIGRATION_V2_SQL);
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      }
    });
  }
}

export function getDb(): DatabaseSync {
  const targetPath = getDbPath();
  if (cachedDb && cachedPath === targetPath) {
    return cachedDb;
  }

  closeDb();

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const db = new DatabaseSync(targetPath);
  try {
    initializeSchema(db);
  } catch (err) {
    try {
      db.close();
    } catch {
      // Ignore close failure during failed initialization
    }
    throw err;
  }

  cachedDb = db;
  cachedPath = targetPath;
  return db;
}

export function closeDb(): void {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // Ignore close error on already-closed connection
    }
    cachedDb = null;
    cachedPath = null;
  }
}

export function checkDbHealth(): { ok: boolean; error?: string } {
  try {
    const db = getDb();
    db.prepare("SELECT 1 AS ok").get();
    return { ok: true };
  } catch {
    return { ok: false, error: "Database SQLite tidak dapat diakses" };
  }
}
