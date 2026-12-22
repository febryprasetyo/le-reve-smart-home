import { connection, NextResponse, type NextRequest } from "next/server";
import { exportBackup } from "@/lib/config-repo";
import { requireAdmin } from "@/lib/settings-auth";

export async function GET(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  try {
    const payload = exportBackup();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `le-reve-backup-${dateStamp}.json`;

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Gagal mengekspor backup konfigurasi" }, { status: 500 });
  }
}
