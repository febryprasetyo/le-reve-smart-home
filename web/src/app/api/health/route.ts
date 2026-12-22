import { connection, NextResponse } from "next/server";
import { isSetupCompleted } from "@/lib/config-repo";
import { checkDbHealth } from "@/lib/db";

export async function GET() {
  await connection();
  const health = checkDbHealth();
  if (!health.ok) {
    return NextResponse.json(
      { ok: false, db: "error", setupCompleted: false },
      { status: 503 },
    );
  }

  try {
    const setupCompleted = isSetupCompleted();
    return NextResponse.json({ ok: true, db: "ok", setupCompleted });
  } catch {
    return NextResponse.json(
      { ok: false, db: "error", setupCompleted: false },
      { status: 503 },
    );
  }
}
