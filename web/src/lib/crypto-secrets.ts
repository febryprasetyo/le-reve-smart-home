import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { getEffectiveAuthSecret } from "./auth-store";

const ALGORITHM = "aes-256-gcm";
const KEY_SALT = "le-reve-secrets-v1";
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const MIN_SECRET_LENGTH = 32;

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
}

function resolveAuthSecret(override?: string): string {
  return override !== undefined ? override : getEffectiveAuthSecret();
}

function deriveKey(authSecret: string): Buffer {
  if (authSecret.length < MIN_SECRET_LENGTH) {
    throw new Error("AUTH_SECRET wajib diisi minimal 32 karakter untuk enkripsi secret");
  }
  return scryptSync(authSecret, KEY_SALT, KEY_LENGTH);
}

export function encryptSecret(plaintext: string, authSecret?: string): EncryptedSecret {
  const key = deriveKey(resolveAuthSecret(authSecret));
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64url"),
    iv: iv.toString("base64url"),
    authTag: authTag.toString("base64url"),
  };
}

/**
 * Mengembalikan null bila dekripsi gagal (mis. AUTH_SECRET berubah atau data rusak)
 * agar server tidak crash dan pengguna dapat mengisi ulang token melalui UI.
 */
export function decryptSecret(payload: EncryptedSecret, authSecret?: string): string | null {
  try {
    const secret = resolveAuthSecret(authSecret);
    if (secret.length < MIN_SECRET_LENGTH) return null;

    const iv = Buffer.from(payload.iv, "base64url");
    const authTag = Buffer.from(payload.authTag, "base64url");
    const ciphertext = Buffer.from(payload.ciphertext, "base64url");

    if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) return null;

    const key = scryptSync(secret, KEY_SALT, KEY_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

/** Hint singkat 4 karakter terakhir token untuk tampilan admin; tidak pernah menampilkan token penuh. */
export function tokenHint(token: string | null | undefined): string | null {
  if (!token || token.length === 0) return null;
  if (token.length <= 4) return "****";
  return `...${token.slice(-4)}`;
}
