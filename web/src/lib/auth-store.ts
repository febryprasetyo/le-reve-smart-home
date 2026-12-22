import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, getDbPath, withTransaction } from "./db";

export const MIN_AUTH_SECRET_LENGTH = 32;
export const MIN_PASSWORD_LENGTH = 8;

const AUTH_CONFIG_KEY = "auth";
const PASSWORD_HASH_PREFIX = "scrypt$";

let cachedSecret: { filePath: string; value: string } | null = null;

interface StoredAuthConfig {
  passwordHash?: string;
  updatedAt?: string;
}

export function getSecretFilePath(): string {
  return path.join(path.dirname(getDbPath()), ".secret");
}

export function resetAuthStoreCache(): void {
  cachedSecret = null;
}

function readValidSecretFile(filePath: string): string | null {
  try {
    const content = fs.readFileSync(filePath, "utf8").trim();
    return content.length >= MIN_AUTH_SECRET_LENGTH ? content : null;
  } catch {
    return null;
  }
}

/**
 * Mengembalikan kunci penandatanganan & enkripsi aktif:
 * 1. Jika env AUTH_SECRET diisi (>= 32 karakter), env selalu diprioritaskan.
 * 2. Jika tidak, baca atau buat otomatis file `.secret` di folder database (`data/.secret`)
 *    dengan izin 0600 sehingga template berjalan zero-env tanpa kehilangan kunci saat restart.
 */
export function getEffectiveAuthSecret(): string {
  const envSecret = process.env.AUTH_SECRET ?? "";
  if (envSecret.length >= MIN_AUTH_SECRET_LENGTH) {
    return envSecret;
  }

  const filePath = getSecretFilePath();
  if (cachedSecret && cachedSecret.filePath === filePath) {
    return cachedSecret.value;
  }

  const existing = readValidSecretFile(filePath);
  if (existing) {
    cachedSecret = { filePath, value: existing };
    return existing;
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const generated = randomBytes(32).toString("base64url");
  try {
    fs.writeFileSync(filePath, generated, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    cachedSecret = { filePath, value: generated };
    return generated;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EEXIST") {
      const concurrent = readValidSecretFile(filePath);
      if (concurrent) {
        cachedSecret = { filePath, value: concurrent };
        return concurrent;
      }
    }
    throw err;
  }
}

function safeEqualText(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("base64url");
  const derived = scryptSync(password, salt, 32).toString("base64url");
  return `${PASSWORD_HASH_PREFIX}${salt}$${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  if (!stored.startsWith(PASSWORD_HASH_PREFIX)) return false;
  const parts = stored.slice(PASSWORD_HASH_PREFIX.length).split("$");
  if (parts.length !== 2) return false;
  const [salt, expectedB64] = parts;
  if (!salt || !expectedB64) return false;

  try {
    const expected = Buffer.from(expectedB64, "base64url");
    if (expected.length === 0) return false;
    const actual = scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function isEnvPasswordOverride(): boolean {
  return (process.env.DASHBOARD_PASSWORD ?? "").length > 0;
}

export function getStoredPasswordHash(): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT value_json FROM app_config WHERE key = ?")
    .get(AUTH_CONFIG_KEY) as { value_json: string } | undefined;

  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value_json) as StoredAuthConfig;
    return typeof parsed.passwordHash === "string" && parsed.passwordHash.length > 0
      ? parsed.passwordHash
      : null;
  } catch {
    return null;
  }
}

export function hasPasswordConfigured(): boolean {
  if (isEnvPasswordOverride()) return true;
  try {
    return getStoredPasswordHash() !== null;
  } catch {
    return false;
  }
}

export function verifyEffectivePassword(input: string): boolean {
  if (!input) return false;
  if (isEnvPasswordOverride()) {
    return safeEqualText(input, process.env.DASHBOARD_PASSWORD ?? "");
  }
  try {
    const stored = getStoredPasswordHash();
    if (!stored) return false;
    return verifyPasswordHash(input, stored);
  } catch {
    return false;
  }
}

export function setStoredPassword(
  newPassword: string,
  clientIp = "lokal",
  action = "password_set",
): void {
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter`);
  }

  const db = getDb();
  const now = new Date().toISOString();
  const value: StoredAuthConfig = {
    passwordHash: hashPassword(newPassword),
    updatedAt: now,
  };
  const summary =
    action === "password_bootstrap"
      ? "Kata sandi admin awal dibuat melalui Setup Wizard."
      : "Kata sandi admin diperbarui melalui halaman Pengaturan.";

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO app_config (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    ).run(AUTH_CONFIG_KEY, JSON.stringify(value), now);

    db.prepare(
      `INSERT INTO settings_audit (action, summary, client_ip, created_at)
       VALUES (?, ?, ?, ?)`,
    ).run(action, summary, clientIp, now);
  });
}
