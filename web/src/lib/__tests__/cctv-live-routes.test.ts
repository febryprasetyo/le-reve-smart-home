import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET as proxyGet } from "@/app/api/cctv/frigate/[...path]/route";
import { GET as hlsGet } from "@/app/api/cctv/hls/[...path]/route";
import * as webrtc from "@/app/api/cctv/webrtc/route";
import { saveSettings } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";
import { frigateRequest } from "@/lib/frigate-server";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("@/lib/frigate-server", () => ({ frigateRequest: vi.fn() }));

const upstream = vi.mocked(frigateRequest);
const BASE = "http://localhost:3000/api/cctv";

function offer(src: string, body = "v=0\r\n", headers: Record<string, string> = {}) {
  return webrtc.POST(
    new NextRequest(`${BASE}/webrtc?src=${src}`, {
      method: "POST",
      body,
      headers: { host: "localhost:3000", "Content-Type": "application/sdp", ...headers },
    }),
  );
}

function hls(p: string) {
  const req = new NextRequest(`${BASE}/hls/${p}`);
  const segments = p.split("?")[0].split("/");
  return hlsGet(req, { params: Promise.resolve({ path: segments }) });
}

describe("route live CCTV", () => {
  let tmpDir: string;
  const origDbPath = process.env.LE_REVE_DB_PATH;
  const origSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-live-"));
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
    upstream.mockReset();
    upstream.mockImplementation(async () => new Response("ok"));
  });

  afterEach(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (origDbPath === undefined) delete process.env.LE_REVE_DB_PATH;
    else process.env.LE_REVE_DB_PATH = origDbPath;
    if (origSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = origSecret;
  });

  describe("webrtc", () => {
    it("meneruskan offer dan mengembalikan answer", async () => {
      upstream.mockResolvedValue(new Response("v=0 answer", { status: 201 }));
      const res = await offer("carport", "v=0 offer");
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/sdp");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(await res.text()).toBe("v=0 answer");
      const [url, init] = upstream.mock.calls[0];
      expect(url).toBe("/api/go2rtc/webrtc?src=carport");
      expect(init?.method).toBe("POST");
      expect(init?.body).toBe("v=0 offer");
    });

    it.each<Record<string, string>>([{ "cf-ray": "x" }, { host: "rumah.example.com" }])("403 bila jarak jauh %o", async (h) => {
      const res = await offer("carport", "v=0", h);
      expect(res.status).toBe(403);
      expect(upstream).not.toHaveBeenCalled();
    });

    it.each(["garasi", "", "carport%26src%3Dx"])("400 untuk src %j", async (src) => {
      expect((await offer(src)).status).toBe(400);
      expect(upstream).not.toHaveBeenCalled();
    });

    it("400 bila body > 16 KB atau kosong, 415 bila bukan application/sdp", async () => {
      expect((await offer("carport", "a".repeat(16 * 1024 + 1))).status).toBe(400);
      expect((await offer("carport", "")).status).toBe(400);
      for (const type of ["application/json", "text/plain"]) {
        expect((await offer("carport", "{}", { "Content-Type": type })).status).toBe(415);
      }
      expect(upstream).not.toHaveBeenCalled();
    });

    it("hanya mengekspor POST (metode lain 405 oleh Next)", () => {
      expect(Object.keys(webrtc)).toEqual(["POST"]);
    });

    it("error upstream tidak membocorkan alamat internal", async () => {
      upstream.mockResolvedValueOnce(new Response("http://192.168.1.20", { status: 500 }));
      const bad = await offer("carport");
      expect(bad.status).toBe(502);
      expect(await bad.text()).not.toContain("192.168");
      upstream.mockRejectedValueOnce(new Error("FRIGATE_DISABLED"));
      const off = await offer("carport");
      expect(off.status).toBe(503);
      expect(await off.json()).toEqual({ error: "Frigate belum diatur di Pengaturan" });
    });
  });

  it("Frigate nonaktif → 503 seragam di proxy, hls, dan webrtc", async () => {
    upstream.mockRejectedValue(new Error("FRIGATE_DISABLED"));
    const proxy = await proxyGet(new NextRequest(`${BASE}/frigate/api/version`), {
      params: Promise.resolve({ path: ["api", "version"] }),
    });
    for (const res of [proxy, await hls("stream.m3u8?src=carport")]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "Frigate belum diatur di Pengaturan" });
    }
    saveSettings({ frigate: { enabled: false, url: "", defaultMode: "snapshot" } });
    expect((await offer("carport")).status).toBe(503);
  });

  describe("hls", () => {
    it.each([
      ["stream.m3u8?src=carport", "/api/go2rtc/api/stream.m3u8?src=carport&mp4"],
      ["hls/playlist.m3u8?id=Ab12", "/api/go2rtc/api/hls/playlist.m3u8?id=Ab12"],
      ["hls/init.mp4?id=Ab12", "/api/go2rtc/api/hls/init.mp4?id=Ab12"],
      ["hls/segment.m4s?id=Ab12&n=3", "/api/go2rtc/api/hls/segment.m4s?id=Ab12&n=3"],
      ["hls/segment.m4s?id=Ab12&n=x&src=y", "/api/go2rtc/api/hls/segment.m4s?id=Ab12"],
    ])("memetakan %s", async (from, to) => {
      upstream.mockResolvedValue(
        new Response("#EXTM3U", { headers: { "Content-Type": "application/vnd.apple.mpegurl" } }),
      );
      const res = await hls(from);
      expect(res.status).toBe(200);
      expect(upstream.mock.calls[0][0]).toBe(to);
      expect(res.headers.get("Content-Type")).toBe("application/vnd.apple.mpegurl");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it.each([
      "stream.m3u8",
      "stream.m3u8?src=garasi",
      "hls/segment.ts?id=Ab12",
      "hls/other.m3u8?id=Ab12",
      "hls/playlist.m3u8",
      "hls/playlist.m3u8?id=a-b",
      `hls/playlist.m3u8?id=${"a".repeat(33)}`,
      "api/config",
    ])("404 untuk %s", async (p) => {
      expect((await hls(p)).status).toBe(404);
      expect(upstream).not.toHaveBeenCalled();
    });

    it("error upstream tidak membocorkan alamat internal", async () => {
      upstream.mockRejectedValueOnce(new Error("connect ECONNREFUSED 192.168.1.20"));
      const res = await hls("stream.m3u8?src=carport");
      expect(res.status).toBe(502);
      expect(await res.text()).not.toContain("192.168");
      upstream.mockResolvedValueOnce(new Response("no", { status: 401 }));
      expect((await hls("stream.m3u8?src=carport")).status).toBe(502);
    });
  });
});
