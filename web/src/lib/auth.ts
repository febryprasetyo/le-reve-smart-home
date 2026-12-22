import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  getEffectiveAuthSecret,
  hasPasswordConfigured,
  MIN_AUTH_SECRET_LENGTH,
  verifyEffectivePassword,
} from "./auth-store";

/**
 * Akses jarak jauh (lewat Cloudflare Tunnel / domain) wajib login; akses dari jaringan lokal tidak.
 *
 * Zero-Env:
 *   Kata sandi disimpan sebagai hash scrypt di SQLite (`data/le-reve.db`) lewat Setup Wizard (/setup),
 *   dan kunci penandatanganan dibuat otomatis di `data/.secret` bila env AUTH_SECRET kosong.
 *
 * Override opsional via env:
 *   DASHBOARD_PASSWORD  kata sandi darurat (memprioritaskan nilai env di atas hash SQLite)
 *   AUTH_SECRET         kunci acak (>= 32 karakter) untuk cookie sesi & enkripsi secret
 * Bila kata sandi belum dibuat, akses jarak jauh tetap ditolak (fail closed).
 */

export const SESSION_COOKIE = "lereve_session";
export const SESSION_DAYS = 30;

export function isAuthConfigured(): boolean {
  try {
    return hasPasswordConfigured() && getEffectiveAuthSecret().length >= MIN_AUTH_SECRET_LENGTH;
  } catch {
    return false;
  }
}

export const authConfigured = isAuthConfigured();

const PRIVATE_HOST = [
  /^localhost$/i,
  /\.local$/i,
  /^127\.\d+\.\d+\.\d+$/,
  /^10\.\d+\.\d+\.\d+$/,
  /^192\.168\.\d+\.\d+$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/,
  /^\[?::1\]?$/,
];

/**
 * Permintaan dianggap lokal hanya bila host-nya alamat jaringan lokal DAN tidak membawa header Cloudflare.
 * Cloudflare selalu menambahkan `cf-connecting-ip`/`cf-ray`, dan cloudflared meneruskan host domain,
 * sehingga semua yang datang lewat tunnel terhitung jarak jauh.
 */
export function isLocalRequest(headers: Headers): boolean {
  if (headers.has("cf-connecting-ip") || headers.has("cf-ray") || headers.has("cf-access-jwt-assertion")) return false;
  const host = (headers.get("host") ?? "").replace(/:\d+$/, "");
  return PRIVATE_HOST.some((re) => re.test(host));
}

function sign(value: string): string {
  return createHmac("sha256", getEffectiveAuthSecret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function checkPassword(input: string): boolean {
  return isAuthConfigured() && verifyEffectivePassword(input);
}

/** Token sesi: "<kedaluwarsa ms>.<tanda tangan>". Tanpa data pengguna, cukup bukti pernah login. */
export function createSessionToken(now = Date.now()): string {
  const exp = String(now + SESSION_DAYS * 86_400_000);
  return `${exp}.${sign(exp)}`;
}

export function verifySessionToken(token: string | undefined, now = Date.now()): boolean {
  if (!isAuthConfigured() || !token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return safeEqual(sig, sign(exp));
}

/** IP klien untuk pembatasan percobaan login. */
export function clientIp(headers: Headers): string {
  return headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "lokal";
}
