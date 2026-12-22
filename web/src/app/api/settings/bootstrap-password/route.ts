import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isLocalRequest } from "@/lib/auth";
import {
  hasPasswordConfigured,
  MIN_PASSWORD_LENGTH,
  setStoredPassword,
} from "@/lib/auth-store";
import { getAdminClientIp, setAdminCookie } from "@/lib/settings-auth";

const bootstrapSchema = z
  .object({
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`)
      .max(128, "Kata sandi maksimal 128 karakter."),
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Konfirmasi kata sandi tidak cocok.",
    path: ["confirmPassword"],
  });

export async function POST(request: NextRequest) {
  await connection();

  if (!isLocalRequest(request.headers)) {
    return NextResponse.json(
      { error: "Pembuatan kata sandi awal hanya diizinkan dari jaringan lokal (LAN)." },
      { status: 403 },
    );
  }

  if (hasPasswordConfigured()) {
    return NextResponse.json(
      { error: "Kata sandi admin sudah dibuat." },
      { status: 409 },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = bootstrapSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data kata sandi tidak valid." },
      { status: 400 },
    );
  }

  const ip = getAdminClientIp(request.headers);
  const now = Date.now();
  try {
    setStoredPassword(parsed.data.password, ip, "password_bootstrap");
  } catch {
    return NextResponse.json(
      { error: "Gagal menyimpan kata sandi admin." },
      { status: 500 },
    );
  }

  const res = NextResponse.json({ ok: true, expiresAt: "" });
  const expiresAt = setAdminCookie(res, request.headers, request.nextUrl.protocol, now);
  const finalRes = NextResponse.json({ ok: true, expiresAt });
  const cookie = res.cookies.get("lereve_admin");
  if (cookie) {
    finalRes.cookies.set(cookie);
  }
  return finalRes;
}
