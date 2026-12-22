import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  isEnvPasswordOverride,
  MIN_PASSWORD_LENGTH,
  setStoredPassword,
} from "@/lib/auth-store";
import {
  checkAdminPassword,
  getAdminClientIp,
  requireAdmin,
  setAdminCookie,
} from "@/lib/settings-auth";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi."),
    newPassword: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`)
      .max(128, "Kata sandi baru maksimal 128 karakter."),
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi baru wajib diisi."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Konfirmasi kata sandi baru tidak cocok.",
    path: ["confirmPassword"],
  });

export async function POST(request: NextRequest) {
  await connection();

  const denied = requireAdmin(request);
  if (denied) return denied;

  if (isEnvPasswordOverride()) {
    return NextResponse.json(
      {
        error:
          "Kata sandi sedang dikunci oleh variabel lingkungan DASHBOARD_PASSWORD. Hapus dari .env jika ingin mengubah dari UI.",
      },
      { status: 409 },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data kata sandi tidak valid." },
      { status: 400 },
    );
  }

  if (!checkAdminPassword(parsed.data.currentPassword)) {
    return NextResponse.json(
      { error: "Kata sandi saat ini salah." },
      { status: 401 },
    );
  }

  const ip = getAdminClientIp(request.headers);
  const now = Date.now();
  try {
    setStoredPassword(parsed.data.newPassword, ip, "password_change");
  } catch {
    return NextResponse.json(
      { error: "Gagal memperbarui kata sandi admin." },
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
