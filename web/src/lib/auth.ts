import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Akses jarak jauh (lewat Cloudflare Tunnel / domain) wajib login; akses dari jaringan lokal tidak.
 *
 * Env:
 *   DASHBOARD_PASSWORD  kata sandi login
 *   AUTH_SECRET         kunci acak (≥ 32 karakter) untuk menandatangani cookie sesi
 * Bila salah satunya kosong, akses jarak jauh ditolak (fail closed).
 */

export const SESSION_COOKIE = "lereve_session";
export const SESSION_DAYS = 30;

const PASSWORD = process.env.DASHBOARD_PASSWORD ?? "";
const SECRET = process.env.AUTH_SECRET ?? "";

export const authConfigured = PASSWORD.length > 0 && SECRET.length >= 32;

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
  return createHmac("sha256", SECRET).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function checkPassword(input: string): boolean {
  return authConfigured && safeEqual(input, PASSWORD);
}

/** Token sesi: "<kedaluwarsa ms>.<tanda tangan>". Tanpa data pengguna, cukup bukti pernah login. */
export function createSessionToken(now = Date.now()): string {
  const exp = String(now + SESSION_DAYS * 86_400_000);
  return `${exp}.${sign(exp)}`;
}

export function verifySessionToken(token: string | undefined, now = Date.now()): boolean {
  if (!authConfigured || !token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return safeEqual(sig, sign(exp));
}

/** IP klien untuk pembatasan percobaan login. */
export function clientIp(headers: Headers): string {
  return headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "lokal";
}
