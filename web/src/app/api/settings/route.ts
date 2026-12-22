import { connection, NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { getAdminConfig, listAuditLogs, saveSettings } from "@/lib/config-repo";
import { settingsUpdatePayloadSchema } from "@/lib/config-schema";
import { sanitizeErrorMessage } from "@/lib/ha-server";
import { invalidateAllRuntimeCaches } from "@/lib/runtime-caches";
import { getAdminClientIp, requireAdmin } from "@/lib/settings-auth";

export async function GET(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  try {
    const config = getAdminConfig();
    const audit = listAuditLogs(20);
    return NextResponse.json(
      {
        config,
        secrets: config.secrets,
        legacyEnvDetected: config.legacyEnvDetected,
        audit,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Gagal membaca konfigurasi pengaturan" },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawBody = await request.json().catch(() => null);
  const parsed = settingsUpdatePayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Data pengaturan tidak valid",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 },
    );
  }

  try {
    const ip = getAdminClientIp(request.headers);
    const config = saveSettings(parsed.data, ip);
    invalidateAllRuntimeCaches();
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: "Data pengaturan tidak valid" }, { status: 400 });
    }
    const secrets = [
      parsed.data.haToken ?? "",
      parsed.data.frigatePassword ?? "",
      parsed.data.frigateToken ?? "",
    ].filter(Boolean);
    const message = sanitizeErrorMessage(err, "Gagal menyimpan pengaturan", secrets);
    const status = message.includes("tidak valid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
