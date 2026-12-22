import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/settings-auth";

const TIMEOUT_MS = 8000;
const USER_AGENT = "LeReve-Dashboard/1.0";

const querySchema = z
  .string()
  .trim()
  .min(2, "Kata kunci minimal 2 karakter")
  .max(60, "Kata kunci maksimal 60 karakter");

interface MyQuranSearchResponse {
  status?: boolean;
  data?: Array<{ id?: string; lokasi?: string }>;
}

export async function GET(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawQ = request.nextUrl.searchParams.get("q") ?? "";
  const parsed = querySchema.safeParse(rawQ);
  if (!parsed.success) {
    return NextResponse.json(
      { cities: [], error: parsed.error.issues[0]?.message ?? "Kata kunci tidak valid" },
      { status: 400 },
    );
  }

  try {
    const encoded = encodeURIComponent(parsed.data);
    const res = await fetch(`https://api.myquran.com/v2/sholat/kota/cari/${encoded}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) {
      return NextResponse.json(
        { cities: [], error: "Gagal mencari kota jadwal sholat" },
        { status: 502 },
      );
    }

    const body = (await res.json()) as MyQuranSearchResponse;
    const cities = Array.isArray(body?.data)
      ? body.data
          .filter(
            (c): c is { id: string; lokasi: string } =>
              typeof c?.id === "string" && typeof c?.lokasi === "string",
          )
          .slice(0, 30)
          .map((c) => ({ id: c.id, lokasi: c.lokasi }))
      : [];

    return NextResponse.json({ cities });
  } catch {
    return NextResponse.json(
      { cities: [], error: "Tidak dapat menghubungi API jadwal sholat MyQuran" },
      { status: 502 },
    );
  }
}
