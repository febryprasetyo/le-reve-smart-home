import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { discoverHaEntities } from "@/lib/ha-server";
import { requireAdmin } from "@/lib/settings-auth";

const discoverSchema = z.object({
  url: z.string().trim().max(500).optional(),
  token: z.string().max(4096).optional(),
  domain: z.string().trim().max(64).optional(),
});

export async function POST(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawBody = await request.json().catch(() => ({}));
  const parsed = discoverSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload discovery tidak valid" }, { status: 400 });
  }

  const result = await discoverHaEntities(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error, entities: [] }, { status: 502 });
  }

  return NextResponse.json({ entities: result.entities });
}
