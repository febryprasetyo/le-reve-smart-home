import { connection, NextResponse, type NextRequest } from "next/server";
import { isLocalRequest } from "@/lib/auth";

/** Dipakai UI untuk memutuskan apakah tombol "Keluar" perlu ditampilkan (hanya akses jarak jauh). */
export async function GET(request: NextRequest) {
  await connection();
  return NextResponse.json({ remote: !isLocalRequest(request.headers) });
}
