import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { POST as control } from "@/app/api/cctv/control/route";
import { GET as events } from "@/app/api/cctv/events/route";
import { POST as retain } from "@/app/api/cctv/events/[id]/retain/route";
import { GET as logs } from "@/app/api/cctv/logs/route";
import { POST as restart } from "@/app/api/cctv/restart/route";
import { saveSettings } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";
import { ADMIN_COOKIE, createAdminToken } from "@/lib/settings-auth";

// connection() butuh konteks request Next.js, yang tidak ada di vitest.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const env = ["LE_REVE_DB_PATH", "AUTH_SECRET", "DASHBOARD_PASSWORD"] as const;
const original = env.map((key) => process.env[key]);

const camera = (name: string) => ({
  id: `cam-${name}`,
  kind: "camera" as const,
  entityId: `camera.${name}`,
  name,
  meta: { source: "auto", frigateCamera: name, defaultMode: "snapshot", showOnHome: true },
  sortOrder: 0,
  enabled: true,
});

describe("route kelola Frigate", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-admin-"));
    process.env.LE_REVE_DB_PATH = path.join(tmpDir, "test.db");
    process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef-test";
    process.env.DASHBOARD_PASSWORD = "kata-sandi-uji";
    saveSettings({
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
      devices: [camera("carport"), camera("taman")],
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

  const request = (p: string, admin: boolean, body?: unknown) =>
    new NextRequest(`http://localhost:3000/api/cctv/${p}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(admin && { Cookie: `${ADMIN_COOKIE}=${createAdminToken()}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const mock = (reply: (url: string) => unknown) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => Response.json(reply(String(url))));
  const params = { params: Promise.resolve({ id: "1.5-abc" }) };

  it("tanpa kunci admin: log, restart, favorit, dan mematikan kamera ditolak", async () => {
    const spy = mock(() => ({}));
    const responses = await Promise.all([
      logs(request("logs", false)),
      restart(request("restart", false, {})),
      retain(request("events/1.5-abc/retain", false, { favorite: true }), params),
      control(request("control", false, { kind: "toggle", camera: "cam-carport", key: "enabled", on: false })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("log disamarkan", async () => {
    mock(() => ({ lines: ["rtsp://admin:rahasia@10.0.0.2/s"] }));
    expect(await (await logs(request("logs", true))).json()).toEqual({ lines: ["rtsp://***@10.0.0.2/s"] });
  });

  it.each([
    [true, "POST"],
    [false, "DELETE"],
  ])("favorit %s → %s retain", async (favorite, method) => {
    const spy = mock(() => ({ camera: "carport" }));
    expect((await retain(request("events/1.5-abc/retain", true, { favorite }), params)).status).toBe(200);
    expect(spy.mock.lastCall?.[1]?.method).toBe(method);
    expect(String(spy.mock.lastCall?.[0])).toBe("http://192.168.1.20:5000/api/events/1.5-abc/retain");
  });

  it("favorit kamera asing ditolak", async () => {
    const spy = mock(() => ({ camera: "garasi" }));
    expect((await retain(request("events/1.5-abc/retain", true, { favorite: true }), params)).status).toBe(404);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("daftar objek selalu dibatasi ke kamera terdaftar", async () => {
    const spy = mock(() => [{ id: "1-a", camera: "garasi", label: "person", start_time: 1 }]);
    expect(await (await events(request("events", false))).json()).toEqual({ events: [] });
    expect(new URL(String(spy.mock.calls[0][0])).searchParams.get("cameras")).toBe("carport,taman");
    expect((await events(request("events?camera=garasi", false))).status).toBe(404);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
