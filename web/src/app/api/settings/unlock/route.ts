import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  checkAdminPassword,
  checkRateLimit,
  clearRateLimit,
  getAdminClientIp,
  isAdminAuthConfigured,
  recordLoginFailure,
  setAdminCookie,
} from "@/lib/settings-auth";

const unlockBodySchema = z.object({
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export async function POST(request: NextRequest) {
  await connection();

  if (!isAdminAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Kata sandi admin belum dibuat. Buka halaman /setup dari jaringan lokal untuk membuat kata sandi.",
      },
      { status: 503 },
    );
  }

  const ip = getAdminClientIp(request.headers);
  const now = Date.now();
  const limit = checkRateLimit(ip, now);
  if (limit.limited) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan. Coba lagi ${limit.retryMinutes} menit lagi.` },
      { status: 429 },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = unlockBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Kata sandi wajib diisi." }, { status: 400 });
  }

  if (!checkAdminPassword(parsed.data.password)) {
    recordLoginFailure(ip, now);
    return NextResponse.json({ error: "Kata sandi salah." }, { status: 401 });
  }

  clearRateLimit(ip);
  const res = NextResponse.json({ ok: true, expiresAt: "" });
  const expiresAt = setAdminCookie(res, request.headers, request.nextUrl.protocol, now);
  const finalRes = NextResponse.json({ ok: true, expiresAt });
  const cookie = res.cookies.get("lereve_admin");
  if (cookie) {
    finalRes.cookies.set(cookie);
  }
  return finalRes;
}
