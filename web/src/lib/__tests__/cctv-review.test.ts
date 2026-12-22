import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { DELETE as deleteEvent } from "@/app/api/cctv/events/[id]/route";
import { POST as viewedPost } from "@/app/api/cctv/review/viewed/route";
import { mapReview } from "@/lib/cctv/review";
import { saveSettings } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";
import { ADMIN_COOKIE, createAdminToken } from "@/lib/settings-auth";

// connection() butuh konteks request Next.js, yang tidak ada di vitest.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const raw = {
  id: "1766400000.1-abc",
  camera: "carport",
  severity: "alert",
  start_time: 1766400000.1,
  end_time: null,
  has_been_reviewed: false,
  thumb_path: "/media/frigate/clips/review/thumb-carport-1766400000.1-abc.webp",
  data: { objects: ["person"], zones: ["depan"] },
};

describe("mapReview", () => {
  it("petakan item review", () => {
    const [r] = mapReview([raw]);
    expect(r).toEqual({
      id: "1766400000.1-abc",
      camera: "carport",
      severity: "alert",
      start: 1766400000.1,
      end: null,
      labels: ["person"],
      zones: ["depan"],
      viewed: false,
      thumb: "/api/cctv/frigate/clips/review/thumb-carport-1766400000.1-abc.webp",
    });
  });

  it("menyimpan id event untuk klip dan hapus, id tak aman dibuang", () => {
    const [r] = mapReview([{ ...raw, data: { detections: ["1766400000.2-xyz", "../x", 5] } }]);
    expect(r.detections).toEqual(["1766400000.2-xyz"]);
  });

  it("thumbnail di luar clips/review dikosongkan", () => {
    const [r] = mapReview([{ ...raw, thumb_path: "/media/frigate/clips/review/../../config.yml" }]);
    expect(r.thumb).toBe("");
  });

  it("abaikan item cacat", () => expect(mapReview([{ camera: "x" }, null, 5])).toEqual([]));
  it("bukan array → kosong", () => expect(mapReview({ error: 1 })).toEqual([]));
});

describe("route review CCTV", () => {
  let tmpDir: string;
  const env = ["LE_REVE_DB_PATH", "AUTH_SECRET", "DASHBOARD_PASSWORD"] as const;
  const original = env.map((key) => process.env[key]);

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-review-"));
    process.env.LE_REVE_DB_PATH = path.join(tmpDir, "test.db");
    process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef-test";
    process.env.DASHBOARD_PASSWORD = "uji-saja";
    saveSettings({
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
    });
  });

  afterEach(() => {
    closeDb();
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    env.forEach((key, i) => {
      if (original[i] === undefined) delete process.env[key];
      else process.env[key] = original[i];
    });
  });

  const viewed = (body: string) =>
    viewedPost(new NextRequest("http://localhost:3000/api/cctv/review/viewed", { method: "POST", body }));

  const remove = (id: string, admin = true) =>
    deleteEvent(
      new NextRequest(`http://localhost:3000/api/cctv/events/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: admin ? { cookie: `${ADMIN_COOKIE}=${createAdminToken()}` } : undefined,
      }),
      { params: Promise.resolve({ id }) },
    );

  it.each([
    "bukan json",
    "{}",
    '{"ids":[]}',
    '{"ids":[1]}',
    '{"ids":["../x"]}',
    JSON.stringify({ ids: Array.from({ length: 101 }, (_, i) => `id-${i}`) }),
  ])("viewed menolak body %s", async (body) => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await viewed(body)).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("viewed meneruskan ids ke Frigate", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ success: true }));
    const res = await viewed('{"ids":["1766400000.1-abc"]}');
    expect(res.status).toBe(200);
    expect(String(spy.mock.calls[0][0])).toBe("http://192.168.1.20:5000/api/reviews/viewed");
    expect(spy.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(String(spy.mock.calls[0][1]?.body))).toEqual({ ids: ["1766400000.1-abc"] });
  });

  it("hapus tanpa cookie admin ditolak", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await remove("1766400000.1-abc", false);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Buka kunci Pengaturan untuk menghapus" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("hapus dengan cookie admin meneruskan DELETE", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ success: true }));
    expect((await remove("1766400000.1-abc")).status).toBe(200);
    expect(String(spy.mock.calls[0][0])).toBe("http://192.168.1.20:5000/api/events/1766400000.1-abc");
    expect(spy.mock.calls[0][1]?.method).toBe("DELETE");
  });

  it("hapus menolak id tak sah", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await remove("..")).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    [404, 404],
    [401, 502],
    [500, 502],
  ])("status Frigate %i menjadi %i tanpa detail internal", async (upstream, status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("trace 192.168.1.20", { status: upstream }));
    const res = await remove("1766400000.1-abc");
    expect(res.status).toBe(status);
    expect(await res.text()).not.toContain("192.168");
  });
});
