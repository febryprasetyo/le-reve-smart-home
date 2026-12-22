import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { testFrigateConnection } from "@/lib/frigate-server";
import { requireAdmin } from "@/lib/settings-auth";

const testFrigateSchema = z.object({
  url: z.string().trim().min(1, "URL Frigate wajib diisi").max(500),
  username: z.string().trim().max(120).optional(),
  password: z.string().max(1024).optional(),
  token: z.string().max(4096).optional(),
});

export async function POST(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawBody = await request.json().catch(() => null);
  const parsed = testFrigateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, cameras: [], error: parsed.error.issues[0]?.message ?? "Payload tidak valid" },
      { status: 400 },
    );
  }

  const result = await testFrigateConnection(parsed.data);
  return NextResponse.json(result);
}
