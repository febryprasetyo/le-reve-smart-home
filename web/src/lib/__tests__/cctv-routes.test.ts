import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET as proxyGet } from "@/app/api/cctv/frigate/[...path]/route";
import { GET as statusGet } from "@/app/api/cctv/status/route";
import { saveSettings } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";

// connection() butuh konteks request Next.js, yang tidak ada di vitest.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const BASE = "http://localhost:3000/api/cctv";

function proxy(p: string, headers?: Record<string, string>) {
  const req = new NextRequest(`${BASE}/frigate/${p}`, { headers });
  const segments = p.split("?")[0].split("/");
  return proxyGet(req, { params: Promise.resolve({ path: segments }) });
}

describe("route CCTV", () => {
  let tmpDir: string;
  const origDbPath = process.env.LE_REVE_DB_PATH;
  const origSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-route-"));
    process.env.LE_REVE_DB_PATH = path.join(tmpDir, "test.db");
    process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef-test";
    saveSettings({
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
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
    if (origDbPath === undefined) delete process.env.LE_REVE_DB_PATH;
    else process.env.LE_REVE_DB_PATH = origDbPath;
    if (origSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = origSecret;
  });

  it("meneruskan Range, query, dan header media", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("abcd", {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": "bytes 0-3/10",
          "Accept-Ranges": "bytes",
          "Set-Cookie": "a=b",
        },
      }),
    );
    const res = await proxy("exports/carport_1.mp4?x=1", { Range: "bytes=0-3" });
    expect(String(spy.mock.calls[0][0])).toBe("http://192.168.1.20:5000/exports/carport_1.mp4?x=1");
    expect(new Headers(spy.mock.calls[0][1]?.headers).get("Range")).toBe("bytes=0-3");
    expect(res.status).toBe(206);
    expect(res.headers.get("Content-Range")).toBe("bytes 0-3/10");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Set-Cookie")).toBeNull();
    expect(await res.text()).toBe("abcd");
  });

  it("tidak meneruskan body error atau alamat internal", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    spy.mockResolvedValueOnce(new Response("trace http://192.168.1.20", { status: 500 }));
    expect(await (await proxy("api/version")).text()).not.toContain("192.168");
    spy.mockRejectedValueOnce(new Error("connect ECONNREFUSED 192.168.1.20:5000"));
    const res = await proxy("api/version");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("192.168");
  });

  it("menyaring api/config", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        go2rtc: { streams: { carport: ["rtsp://u:p@10.0.0.2/s"] } },
        cameras: {
          carport: { ffmpeg: { inputs: [{ path: "rtsp://u:p@10.0.0.2/s" }] }, record: { enabled: true } },
          garasi: { record: { enabled: true } },
        },
      }),
    );
    const res = await proxy("api/config");
    expect(await res.json()).toEqual({ cameras: { carport: { record: { enabled: true } } } });
  });

  it.each([401, 403])("status upstream %i menjadi 502", async (status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status }));
    const res = await proxy("api/version");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Gagal menghubungi Frigate" });
  });

  it.each([
    ["0.16.0-abc", "0.16.0-abc"],
    ['{"version":"0.16.0"}', "0.16.0"],
    ["<html>login</html>", null],
    ["x".repeat(33), null],
    ['{"message":"ok"}', null],
  ])("status membaca versi %s", async (raw, version) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).endsWith("/api/version") ? new Response(raw) : Response.json({}),
    );
    const res = await statusGet(new NextRequest(`${BASE}/status`, { headers: { host: "localhost" } }));
    const body = await res.json();
    expect(body.version).toBe(version);
    expect(body.mode === "frigate").toBe(version !== null);
  });

  it("status mode frigate membaca ptz, audio, dan online", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/version")) return new Response("0.16.0");
      if (url.endsWith("/api/config")) {
        return Response.json({
          cameras: { carport: { onvif: { host: "10.0.0.2" }, audio: { enabled: true } } },
        });
      }
      return Response.json({ cameras: { carport: { camera_fps: 0 } } });
    });
    const res = await statusGet(new NextRequest(`${BASE}/status`, { headers: { host: "localhost" } }));
    const body = await res.json();
    expect(body).toMatchObject({ mode: "frigate", remote: false, version: "0.16.0" });
    expect(body.cameras[0]).toMatchObject({ ptz: true, audio: true, online: false });
  });

  it("status tetap jalan bila config dan stats gagal", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).endsWith("/api/version")) return new Response("0.16.0");
      throw new Error("boom");
    });
    const res = await statusGet(new NextRequest(`${BASE}/status`, { headers: { host: "localhost" } }));
    const body = await res.json();
    expect(body.cameras[0]).toMatchObject({ ptz: false, audio: false, online: true });
  });
});
