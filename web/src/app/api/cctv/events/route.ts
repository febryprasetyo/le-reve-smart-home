import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { EVENTS_PAGE_SIZE, mapEvents } from "@/lib/cctv/events";
import { fail, frigateFailure, registeredCameras } from "@/lib/cctv/upstream";
import { frigateRequest } from "@/lib/frigate-server";

const TIMEOUT_MS = 15_000;

const querySchema = z.object({
  camera: z.string().optional(),
  label: z.string().regex(/^[\w -]{1,40}$/).optional(),
  after: z.coerce.number().positive().optional(),
  before: z.coerce.number().positive().optional(),
  favorites: z.literal("1").optional(),
  sort: z.enum(["date_desc", "date_asc", "score_desc"]).optional(),
  q: z.string().trim().min(2).max(120).optional(),
});

/** Daftar objek terlacak; dengan `q` memakai pencarian semantik Frigate. */
export async function GET(req: NextRequest) {
  await connection();

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return fail(400, "Filter tidak valid");
  const { camera, label, after, before, favorites, sort, q } = parsed.data;

  // Tanpa parameter `cameras` Frigate mengembalikan semua kamera, termasuk yang tidak didaftarkan.
  const registered = registeredCameras();
  const cameras = camera ? registered.filter((c) => c === camera) : registered;
  if (cameras.length === 0) return camera ? fail(404, "Kamera tidak terdaftar") : NextResponse.json({ events: [] });

  const params = new URLSearchParams({
    cameras: cameras.join(","),
    limit: String(EVENTS_PAGE_SIZE),
    include_thumbnails: "0",
  });
  if (label) params.set("labels", label);
  if (after) params.set("after", String(after));
  if (before) params.set("before", String(before));
  if (q) params.set("query", q);
  else {
    if (favorites) params.set("favorites", "1");
    if (sort) params.set("sort", sort);
  }

  try {
    const upstream = await frigateRequest(`/api/events${q ? "/search" : ""}?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      timeoutMs: TIMEOUT_MS,
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      if (q && upstream.status === 400) {
        return fail(409, "Pencarian kata belum aktif. Nyalakan semantic_search di konfigurasi Frigate");
      }
      return fail(502, "Gagal menghubungi Frigate");
    }
    const events = mapEvents(await upstream.json(), cameras);
    return NextResponse.json(
      { events: q && favorites ? events.filter((e) => e.favorite) : events },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return frigateFailure(err);
  }
}
