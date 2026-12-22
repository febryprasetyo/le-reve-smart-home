import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { testHaConnection } from "@/lib/ha-server";
import { requireAdmin } from "@/lib/settings-auth";

const testHaSchema = z.object({
  url: z.string().trim().min(1, "URL Home Assistant wajib diisi").max(500),
  token: z.string().max(4096).optional(),
});

export async function POST(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawBody = await request.json().catch(() => null);
  const parsed = testHaSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Payload tidak valid" },
      { status: 400 },
    );
  }

  const result = await testHaConnection(parsed.data);
  return NextResponse.json(result);
}
