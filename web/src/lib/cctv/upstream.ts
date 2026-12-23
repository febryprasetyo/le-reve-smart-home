import { NextResponse } from "next/server";
import { getAdminConfig } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";
import { getAdminCookieValue, isAdminAuthConfigured, verifyAdminToken } from "@/lib/settings-auth";
import { camerasFromDevices } from "./cameras";

const TIMEOUT_MS = 8000;
const NOT_FOUND = "Data tidak ditemukan di Frigate";

export function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Frigate belum diatur → 503; selain itu 502. Pesan tetap: error fetch bisa memuat alamat internal. */
export function frigateFailure(err: unknown) {
  if (err instanceof Error && err.message === "FRIGATE_DISABLED") {
    return fail(503, "Frigate belum diatur di Pengaturan");
  }
  return fail(502, "Gagal menghubungi Frigate");
}

/** Null bila pengguna admin; 503 bila kata sandi admin belum ada, 403 bila masih terkunci. */
export function requireCctvAdmin(req: Request, purpose = "menghapus"): NextResponse | null {
  if (!isAdminAuthConfigured()) return fail(503, "Kata sandi admin belum diatur");
  return verifyAdminToken(getAdminCookieValue(req)) ? null : fail(403, `Buka kunci Pengaturan untuk ${purpose}`);
}

/** Nama Frigate dari semua kamera yang terdaftar dan aktif. */
export function registeredCameras(): string[] {
  return camerasFromDevices(getAdminConfig().devices).flatMap((c) => (c.frigate ? [c.frigate] : []));
}

export function isRegisteredCamera(name: unknown): boolean {
  return camerasFromDevices(getAdminConfig().devices).some((c) => c.frigate !== null && c.frigate === name);
}

/** Null bila event milik kamera terdaftar dan aktif; selain itu respons penolakan. */
export async function rejectForeignEvent(id: string): Promise<NextResponse | null> {
  try {
    // Signal juga membatasi pembacaan body.
    const upstream = await frigateRequest(`/api/events/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return upstream.status === 404 ? fail(404, NOT_FOUND) : fail(502, "Gagal menghubungi Frigate");
    }
    const event = (await upstream.json()) as { camera?: unknown } | null;
    return isRegisteredCamera(event?.camera) ? null : fail(404, NOT_FOUND);
  } catch (err) {
    return frigateFailure(err);
  }
}

/** Wajib JSON: menutup permintaan lintas situs tanpa preflight (text/plain atau form). */
export function rejectNonJson(req: Request): NextResponse | null {
  const type = (req.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  return type === "application/json" ? null : fail(415, "Content-Type harus application/json");
}

/** Semua ekspor di Frigate (semua kamera), atau respons kegagalan. */
export async function fetchExports(): Promise<Record<string, unknown>[] | NextResponse> {
  try {
    const upstream = await frigateRequest("/api/exports", { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return fail(502, "Gagal menghubungi Frigate");
    }
    const list = (await upstream.json()) as unknown;
    if (!Array.isArray(list)) return fail(502, "Gagal menghubungi Frigate");
    return list.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  } catch (err) {
    return frigateFailure(err);
  }
}

/** Null bila ekspor milik kamera terdaftar dan aktif; selain itu respons penolakan. */
export async function rejectForeignExport(id: string): Promise<NextResponse | null> {
  const list = await fetchExports();
  if (!Array.isArray(list)) return list;
  const item = list.find((e) => e.id === id);
  return item && isRegisteredCamera(item.camera) ? null : fail(404, NOT_FOUND);
}

/** Aksi ubah ke Frigate. Body dan pesan error upstream tidak diteruskan: bisa memuat detail internal. */
export async function frigateAction(
  path: string,
  init: RequestInit,
  /** Pesan bila Frigate menolak isi permintaan (400/422). */
  rejected?: string,
): Promise<NextResponse> {
  try {
    const upstream = await frigateRequest(path, init);
    await upstream.body?.cancel();
    if (upstream.status === 404) return fail(404, NOT_FOUND);
    if (rejected && (upstream.status === 400 || upstream.status === 422)) return fail(400, rejected);
    if (!upstream.ok) return fail(502, "Gagal menghubungi Frigate");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return frigateFailure(err);
  }
}
