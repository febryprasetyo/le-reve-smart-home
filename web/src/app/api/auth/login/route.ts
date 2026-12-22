import { connection, NextResponse, type NextRequest } from "next/server";
import {
  checkPassword,
  clientIp,
  createSessionToken,
  isAuthConfigured,
  isLocalRequest,
  SESSION_COOKIE,
  SESSION_DAYS,
} from "@/lib/auth";

// Maksimal 5 percobaan gagal per IP dalam 15 menit.
const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60_000;
const fails = new Map<string, { count: number; until: number }>();

export async function POST(request: NextRequest) {
  await connection();
  if (!isAuthConfigured()) {
    return NextResponse.json(
      { error: "Kata sandi admin belum dibuat. Selesaikan pengaturan awal dari jaringan lokal." },
      { status: 503 },
    );
  }

  const ip = clientIp(request.headers);
  const now = Date.now();
  const entry = fails.get(ip);
  if (entry && entry.until > now && entry.count >= MAX_FAILS) {
    const minutes = Math.ceil((entry.until - now) / 60_000);
    return NextResponse.json({ error: `Terlalu banyak percobaan. Coba lagi ${minutes} menit lagi.` }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";

  if (!checkPassword(password)) {
    const fresh = !entry || entry.until <= now;
    fails.set(ip, { count: fresh ? 1 : entry.count + 1, until: fresh ? now + WINDOW_MS : entry.until });
    return NextResponse.json({ error: "Kata sandi salah." }, { status: 401 });
  }

  fails.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionToken(now), {
    httpOnly: true,
    sameSite: "lax",
    // Lewat tunnel selalu HTTPS; di jaringan lokal (http) cookie tetap boleh dipakai.
    secure: !isLocalRequest(request.headers),
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return res;
}
