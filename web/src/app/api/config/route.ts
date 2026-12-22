import { connection, NextResponse } from "next/server";
import { getPublicConfig } from "@/lib/config-repo";

export async function GET() {
  await connection();
  try {
    const config = getPublicConfig();
    return NextResponse.json(config, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat konfigurasi dashboard" },
      { status: 500 },
    );
  }
}
