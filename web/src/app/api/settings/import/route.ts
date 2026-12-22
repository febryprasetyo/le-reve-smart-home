import { connection, NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { importBackup } from "@/lib/config-repo";
import { backupPayloadSchema } from "@/lib/config-schema";
import { sanitizeErrorMessage } from "@/lib/ha-server";
import { invalidateAllRuntimeCaches } from "@/lib/runtime-caches";
import { getAdminClientIp, requireAdmin } from "@/lib/settings-auth";

export async function POST(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawBody = await request.json().catch(() => null);
  const parsed = backupPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "File backup tidak sesuai format skema Le Rêve v1",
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
    const config = importBackup(parsed.data, ip);
    invalidateAllRuntimeCaches();
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: "Data backup tidak valid" }, { status: 400 });
    }
    const message = sanitizeErrorMessage(err, "Gagal memulihkan backup konfigurasi");
    const status = message.includes("tidak valid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
