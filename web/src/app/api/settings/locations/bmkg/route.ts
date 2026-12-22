import { connection, NextResponse, type NextRequest } from "next/server";
import { bmkgAdm4Schema } from "@/lib/config-schema";
import { requireAdmin } from "@/lib/settings-auth";

const BMKG_URL = process.env.BMKG_API_URL ?? "https://api.bmkg.go.id/publik/prakiraan-cuaca";
const TIMEOUT_MS = 8000;
const USER_AGENT = "LeReve-Dashboard/1.0";

interface BmkgLookupResponse {
  lokasi?: {
    desa?: string;
    kecamatan?: string;
    kotkab?: string;
    provinsi?: string;
    lat?: number;
    lon?: number;
  };
}

export async function GET(request: NextRequest) {
  await connection();
  const denied = requireAdmin(request);
  if (denied) return denied;

  const rawAdm4 = request.nextUrl.searchParams.get("adm4") ?? "";
  const parsed = bmkgAdm4Schema.safeParse(rawAdm4);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Format kode BMKG adm4 harus NN.NN.NN.NNNN" },
      { status: 400 },
    );
  }

  try {
    const url = new URL(BMKG_URL);
    url.searchParams.set("adm4", parsed.data);
    const res = await fetch(url.toString(), {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: "Kode wilayah tidak ditemukan di BMKG" },
        { status: res.status === 404 ? 404 : 502 },
      );
    }

    const body = (await res.json()) as BmkgLookupResponse;
    const lokasi = body?.lokasi;
    if (!lokasi || !lokasi.desa) {
      return NextResponse.json(
        { ok: false, error: "Data wilayah BMKG tidak lengkap untuk kode tersebut" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      adm4: parsed.data,
      desa: lokasi.desa,
      kecamatan: lokasi.kecamatan ?? "",
      kotkab: lokasi.kotkab ?? "",
      provinsi: lokasi.provinsi ?? "",
      lat: typeof lokasi.lat === "number" ? lokasi.lat : -6.24,
      lon: typeof lokasi.lon === "number" ? lokasi.lon : 107.12,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Tidak dapat menghubungi API BMKG" },
      { status: 502 },
    );
  }
}
