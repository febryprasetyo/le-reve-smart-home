import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, tokenHint } from "../crypto-secrets";

const VALID_SECRET = "a".repeat(40);
const OTHER_SECRET = "b".repeat(40);

describe("crypto-secrets", () => {
  it("encrypts and decrypts a secret round-trip with AES-256-GCM", () => {
    const plaintext = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test-token-9f2a";
    const encrypted = encryptSecret(plaintext, VALID_SECRET);

    expect(encrypted.ciphertext).toBeTruthy();
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.authTag).toBeTruthy();
    expect(encrypted.ciphertext).not.toContain(plaintext);

    const decrypted = decryptSecret(encrypted, VALID_SECRET);
    expect(decrypted).toBe(plaintext);
  });

  it("produces a unique IV on every encryption", () => {
    const plaintext = "same-secret-value";
    const first = encryptSecret(plaintext, VALID_SECRET);
    const second = encryptSecret(plaintext, VALID_SECRET);

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
    expect(decryptSecret(first, VALID_SECRET)).toBe(plaintext);
    expect(decryptSecret(second, VALID_SECRET)).toBe(plaintext);
  });

  it("returns null when auth tag or ciphertext is tampered", () => {
    const encrypted = encryptSecret("sensitive-token-1234", VALID_SECRET);

    const flipFirstByte = (b64url: string) => {
      const buf = Buffer.from(b64url, "base64url");
      buf[0] ^= 0xff;
      return buf.toString("base64url");
    };

    const tamperedTag = {
      ...encrypted,
      authTag: flipFirstByte(encrypted.authTag),
    };
    expect(decryptSecret(tamperedTag, VALID_SECRET)).toBeNull();

    const tamperedCipher = {
      ...encrypted,
      ciphertext: flipFirstByte(encrypted.ciphertext),
    };
    expect(decryptSecret(tamperedCipher, VALID_SECRET)).toBeNull();
  });

  it("returns null when AUTH_SECRET changes", () => {
    const encrypted = encryptSecret("ha-token-value-xyz", VALID_SECRET);
    expect(decryptSecret(encrypted, OTHER_SECRET)).toBeNull();
  });

  it("fails loudly on encrypt when AUTH_SECRET is missing or shorter than 32 chars", () => {
    expect(() => encryptSecret("secret", "")).toThrow();
    expect(() => encryptSecret("secret", "short-secret")).toThrow();
    expect(decryptSecret(encryptSecret("ok", VALID_SECRET), "short")).toBeNull();
  });

  it("formats tokenHint with only the last 4 characters and masks very short tokens", () => {
    expect(tokenHint("abcdef12349f2a")).toBe("...9f2a");
    expect(tokenHint("1234")).toBe("****");
    expect(tokenHint("abc")).toBe("****");
    expect(tokenHint("")).toBeNull();
    expect(tokenHint(null)).toBeNull();
    expect(tokenHint(undefined)).toBeNull();
  });
});
