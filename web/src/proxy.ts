import { NextResponse, type NextRequest } from "next/server";
import { authConfigured, isLocalRequest, SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

// Browser mengambil manifest tanpa cookie, jadi harus terbuka agar nama dan ikon aplikasi terbaca lewat domain.
const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout", "/api/health", "/manifest.webmanifest"];

/** Lokal: bebas. Lewat tunnel/domain: wajib sesi login yang sah. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isLocalRequest(request.headers)) return NextResponse.next();
  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();
  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    const error = authConfigured ? "Perlu login" : "Akses jarak jauh belum dikonfigurasi";
    return NextResponse.json({ error }, { status: 401 });
  }
  // Di balik tunnel, URL internal server (localhost:3000) bukan alamat yang dilihat browser:
  // susun dari host & protokol yang diteruskan cloudflared.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0] ?? "https";
  const next = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(new URL(`/login${next}`, `${proto}://${host}`));
}

export const config = {
  matcher: [
    // Semua API wajib diperiksa, termasuk yang berakhiran ekstensi gambar (snapshot, thumbnail).
    "/api/:path*",
    // Aset statis (CSS/JS, gambar publik) tetap bisa dimuat, termasuk oleh halaman login.
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|webp|svg|ico)$).*)",
  ],
};
