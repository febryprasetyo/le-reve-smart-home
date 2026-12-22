import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { DELETE as deleteExport, PATCH as renameExport } from "@/app/api/cctv/exports/[id]/route";
import { POST as createExport } from "@/app/api/cctv/exports/route";
import { mapExports, validateExportRange } from "@/lib/cctv/export";
import { saveSettings } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";
import { ADMIN_COOKIE, createAdminToken } from "@/lib/settings-auth";

// connection() butuh konteks request Next.js, yang tidak ada di vitest.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

describe("validateExportRange", () => {
  const now = 1766400000;
  const check = (start: number, end: number, running = 0) => validateExportRange({ start, end, now, running });
  const error = (text: string) => ({ ok: false, error: text });

  it("valid", () => expect(check(now - 600, now - 60)).toEqual({ ok: true }));
  it("tepat 60 menit", () => expect(check(now - 3600, now)).toEqual({ ok: true }));
  it("mulai >= selesai", () => expect(check(now, now)).toEqual(error("Waktu mulai harus sebelum waktu selesai.")));
  it("> 60 menit", () => expect(check(now - 3601, now)).toEqual(error("Rentang ekspor maksimal 60 menit.")));
  it("masa depan", () => expect(check(now - 60, now + 60)).toEqual(error("Waktu selesai tidak boleh di masa depan.")));
  it("2 berjalan", () =>
    expect(check(now - 600, now - 60, 2)).toEqual(error("Tunggu ekspor yang sedang berjalan selesai.")));
});

describe("mapExports", () => {
  const raw = {
    id: "carport_abc123",
    camera: "carport",
    name: "Paket",
    date: 1766400000,
    video_path: "/media/frigate/exports/carport_20261222-abc123.mp4",
    in_progress: false,
  };

  it("petakan item ekspor, terbaru dulu", () => {
    expect(mapExports([raw, { ...raw, id: "carport_new", date: 1766400100, in_progress: true }])).toEqual([
      {
        id: "carport_new",
        camera: "carport",
        name: "Paket",
        date: 1766400100,
        inProgress: true,
        file: "carport_20261222-abc123.mp4",
      },
      {
        id: "carport_abc123",
        camera: "carport",
        name: "Paket",
        date: 1766400000,
        inProgress: false,
        file: "carport_20261222-abc123.mp4",
      },
    ]);
  });

  it("nama berkas tak sah dikosongkan", () => {
    for (const video_path of ["/x/garasi_1.mp4", "/x/carport_%2e.mp4", "/x/carport_1.txt", 5]) {
      expect(mapExports([{ ...raw, video_path }])[0].file).toBeNull();
    }
  });

  it("abaikan item cacat dan bukan array", () => {
    expect(mapExports([null, 5, { id: "../x", camera: "carport" }, { id: "a" }])).toEqual([]);
    expect(mapExports({ error: 1 })).toEqual([]);
  });
});

describe("route ekspor CCTV", () => {
  let tmpDir: string;
  const env = ["LE_REVE_DB_PATH", "AUTH_SECRET", "DASHBOARD_PASSWORD"] as const;
  const original = env.map((key) => process.env[key]);
  const base = "http://192.168.1.20:5000";

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-export-"));
    process.env.LE_REVE_DB_PATH = path.join(tmpDir, "test.db");
    process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef-test";
    process.env.DASHBOARD_PASSWORD = "uji-saja";
    saveSettings({
      frigate: { enabled: true, url: base, defaultMode: "snapshot" },
      devices: [
        {
          id: "cam-1",
          kind: "camera",
          entityId: "camera.carport",
          name: "Carport",
          meta: { source: "auto", frigateCamera: "carport", defaultMode: "snapshot", showOnHome: true },
          sortOrder: 0,
          enabled: true,
        },
      ],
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

  /** Frigate tiruan: GET /api/exports menjawab `list`, aksi ubah menjawab `status`. */
  const mockFrigate = (list: unknown = [], status = 200) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) =>
      init?.method && init.method !== "GET"
        ? new Response("trace 192.168.1.20", { status })
        : Response.json(list),
    );

  const calls = (spy: ReturnType<typeof mockFrigate>) =>
    spy.mock.calls.map(([url, init]) => [init?.method ?? "GET", String(url)]);

  const jsonRequest = (url: string, method: string, body: string, type: string) =>
    new NextRequest(`http://localhost:3000${url}`, { method, headers: { "Content-Type": type }, body });

  const create = (body: unknown, type = "application/json") =>
    createExport(
      jsonRequest("/api/cctv/exports", "POST", typeof body === "string" ? body : JSON.stringify(body), type),
    );

  const rename = (id: string, body: unknown, type = "application/json") =>
    renameExport(jsonRequest(`/api/cctv/exports/${id}`, "PATCH", JSON.stringify(body), type), {
      params: Promise.resolve({ id }),
    });

  const remove = (id: string, admin = true) =>
    deleteExport(
      new NextRequest(`http://localhost:3000/api/cctv/exports/${id}`, {
        method: "DELETE",
        headers: admin ? { cookie: `${ADMIN_COOKIE}=${createAdminToken()}` } : undefined,
      }),
      { params: Promise.resolve({ id }) },
    );

  const end = () => Math.floor(Date.now() / 1000) - 60;
  const valid = () => ({ camera: "carport", start: end() - 600, end: end() });

  it("POST dan PATCH menolak selain application/json", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await create(valid(), "text/plain")).status).toBe(415);
    expect((await rename("carport_abc", { name: "x" }, "text/plain")).status).toBe(415);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    "bukan json",
    "{}",
    '{"camera":"carport","start":1.5,"end":100}',
    '{"camera":"carport","start":"1","end":100}',
    '{"camera":"carport","start":1,"end":100,"name":"  "}',
    JSON.stringify({ camera: "carport", start: 1, end: 100, name: "a".repeat(65) }),
  ])("POST menolak body %s", async (body) => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await create(body)).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("POST menolak kamera tak terdaftar", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await create({ ...valid(), camera: "garasi" })).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });

  it("POST rentang 2 jam → 400 dengan pesan", async () => {
    const spy = mockFrigate();
    const res = await create({ camera: "carport", start: end() - 7200, end: end() });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Rentang ekspor maksimal 60 menit." });
    expect(calls(spy).filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("POST ditolak bila 2 ekspor berjalan, termasuk kamera lain", async () => {
    const spy = mockFrigate([
      { id: "a", camera: "carport", in_progress: true },
      { id: "b", camera: "garasi", in_progress: true },
    ]);
    const res = await create(valid());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Tunggu ekspor yang sedang berjalan selesai." });
    expect(calls(spy)).toEqual([["GET", `${base}/api/exports`]]);
  });

  it("POST meneruskan ekspor ke Frigate", async () => {
    const spy = mockFrigate([{ id: "a", camera: "carport", in_progress: true }]);
    const body = valid();
    const res = await create({ ...body, name: "  Paket datang " });
    expect(res.status).toBe(200);
    expect(calls(spy)[1]).toEqual(["POST", `${base}/api/export/carport/start/${body.start}/end/${body.end}`]);
    expect(JSON.parse(String(spy.mock.calls[1][1]?.body))).toEqual({ playback: "realtime", name: "Paket datang" });
  });

  it.each([
    [400, 400, "Frigate menolak ekspor. Pastikan ada rekaman pada rentang waktu itu."],
    [422, 400, "Frigate menolak ekspor. Pastikan ada rekaman pada rentang waktu itu."],
    [401, 502, "Gagal menghubungi Frigate"],
    [403, 502, "Gagal menghubungi Frigate"],
    [500, 502, "Gagal menghubungi Frigate"],
  ])("POST: status Frigate %i menjadi %i tanpa detail internal", async (upstream, status, error) => {
    mockFrigate([], upstream);
    const res = await create(valid());
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });

  it.each([new Response("trace 192.168.1.20", { status: 500 }), Response.json({ error: 1 })])(
    "POST berhenti bila daftar ekspor tidak terbaca",
    async (response) => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
      const res = await create(valid());
      expect(res.status).toBe(502);
      expect(await res.text()).not.toContain("192.168");
      expect(spy).toHaveBeenCalledTimes(1);
    },
  );

  it("PATCH mengganti nama tanpa cookie admin", async () => {
    const spy = mockFrigate([{ id: "carport_abc", camera: "carport" }]);
    expect((await rename("carport_abc", { name: " Baru " })).status).toBe(200);
    expect(calls(spy)).toEqual([
      ["GET", `${base}/api/exports`],
      ["PATCH", `${base}/api/export/carport_abc/rename`],
    ]);
    expect(JSON.parse(String(spy.mock.calls[1][1]?.body))).toEqual({ name: "Baru" });
  });

  it("PATCH menolak nama dan id tak sah", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect((await rename("carport_abc", { name: "" })).status).toBe(400);
    expect((await rename("carport_abc", { name: "a".repeat(65) })).status).toBe(400);
    expect((await rename("a.b", { name: "x" })).status).toBe(400);
    expect((await remove("..")).status).toBe(400);
    expect((await remove("a".repeat(81))).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("DELETE tanpa cookie admin ditolak", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await remove("carport_abc", false);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Buka kunci Pengaturan untuk menghapus" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("DELETE memeriksa kamera lalu meneruskan", async () => {
    const spy = mockFrigate([{ id: "carport_abc", camera: "carport" }]);
    expect((await remove("carport_abc")).status).toBe(200);
    expect(calls(spy)).toEqual([
      ["GET", `${base}/api/exports`],
      ["DELETE", `${base}/api/export/carport_abc`],
    ]);
  });

  it("hapus ekspor tanpa kata sandi admin → 503", async () => {
    delete process.env.DASHBOARD_PASSWORD;
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await deleteExport(new NextRequest("http://localhost:3000/api/cctv/exports/carport_abc", { method: "DELETE" }), {
      params: Promise.resolve({ id: "carport_abc" }),
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Kata sandi admin belum diatur" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("ekspor kamera tak terdaftar atau tak ada → 404 tanpa aksi", async () => {
    const spy = mockFrigate([{ id: "garasi_abc", camera: "garasi" }]);
    expect((await remove("garasi_abc")).status).toBe(404);
    expect((await rename("garasi_abc", { name: "x" })).status).toBe(404);
    expect((await remove("carport_hilang")).status).toBe(404);
    expect(calls(spy).filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("kegagalan Frigate saat aksi tidak membocorkan detail", async () => {
    mockFrigate([{ id: "carport_abc", camera: "carport" }], 500);
    const res = await remove("carport_abc");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("192.168");
  });
});
