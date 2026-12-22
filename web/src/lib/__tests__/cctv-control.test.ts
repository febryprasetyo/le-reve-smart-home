import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/cctv/control/route";
import { cameraInfo, parseControl, toggleEntity } from "@/lib/cctv/control";
import { saveSettings } from "@/lib/config-repo";
import { closeDb } from "@/lib/db";

// connection() butuh konteks request Next.js, yang tidak ada di vitest.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

it("entity saklar", () => expect(toggleEntity("teras_depan", "recordings")).toBe("switch.teras_depan_recordings"));

describe("parseControl", () => {
  const ids = ["1"];
  const ptz = (action: string, argument?: unknown) =>
    parseControl({ kind: "ptz", camera: "1", action, argument }, ids);

  it("toggle valid", () =>
    expect(parseControl({ kind: "toggle", camera: "1", key: "detect", on: false }, ids)).toEqual({
      kind: "toggle",
      camera: "1",
      key: "detect",
      on: false,
    }));
  it("tolak kamera/key asing", () => {
    expect(parseControl({ kind: "toggle", camera: "9", key: "detect", on: true }, ids)).toBeNull();
    expect(parseControl({ kind: "toggle", camera: "1", key: "rm", on: true }, ids)).toBeNull();
    expect(parseControl({ kind: "toggle", camera: "1", key: "detect", on: "ya" }, ids)).toBeNull();
    expect(parseControl(null, ids)).toBeNull();
  });
  it("ptz move butuh arah", () => {
    expect(ptz("move")).toBeNull();
    expect(ptz("move", "left")).toEqual({ kind: "ptz", camera: "1", action: "move", argument: "left" });
    expect(ptz("move", "in")).toBeNull();
  });
  it("zoom, preset, stop", () => {
    expect(ptz("zoom", "in")).not.toBeNull();
    expect(ptz("zoom", "up")).toBeNull();
    expect(ptz("preset", "Pintu depan-1")).not.toBeNull();
    for (const bad of [undefined, "", "a".repeat(41), "a;b", "a\nb", 5]) expect(ptz("preset", bad)).toBeNull();
    expect(ptz("stop")).toEqual({ kind: "ptz", camera: "1", action: "stop" });
    expect(ptz("stop", "left")).toBeNull();
    expect(ptz("calibrate")).toBeNull();
  });
});

describe("cameraInfo", () => {
  it("retensi, objek, preset", () =>
    expect(
      cameraInfo({
        record: { continuous: { days: 1 }, motion: { days: 3 }, alerts: { retain: { days: 14 } } },
        snapshots: { retain: { default: 10 } },
        objects: { track: ["person", "car"] },
        ptz: { presets: ["rumah"] },
      }),
    ).toEqual({
      retention: ["Rekaman terus-menerus: 1 hari", "Rekaman gerakan: 3 hari", "Peringatan: 14 hari", "Snapshot: 10 hari"],
      objects: ["person", "car"],
      presets: ["rumah"],
    }));
  it("bentuk lama record.retain", () =>
    expect(cameraInfo({ record: { retain: { days: 7 } } }).retention).toEqual(["Rekaman: 7 hari"]));
  it("bentuk tak terduga", () => expect(cameraInfo(undefined)).toEqual({ retention: [], objects: [], presets: [] }));
});

describe("POST /api/cctv/control", () => {
  let tmpDir: string;
  const env = ["LE_REVE_DB_PATH", "AUTH_SECRET"] as const;
  const original = env.map((key) => process.env[key]);
  const base = "http://192.168.1.30:8123";
  const devices = [
    {
      id: "cam-1",
      kind: "camera" as const,
      entityId: "camera.carport",
      name: "Carport",
      meta: { source: "auto", frigateCamera: "carport", defaultMode: "snapshot", showOnHome: true },
      sortOrder: 0,
      enabled: true,
    },
  ];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-control-"));
    process.env.LE_REVE_DB_PATH = path.join(tmpDir, "test.db");
    process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef-test";
    saveSettings({ devices });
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

  const configureHa = () => saveSettings({ ha: { url: base }, haToken: "token-uji-ha" });
  const send = (body: unknown, type = "application/json") =>
    POST(
      new NextRequest("http://localhost:3000/api/cctv/control", {
        method: "POST",
        headers: { "Content-Type": type },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  const toggle = (on: boolean) => ({ kind: "toggle", camera: "cam-1", key: "detect", on });
  const mockHa = (status = 200) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("trace 192.168.1.30", { status }));
  const sent = (spy: ReturnType<typeof mockHa>) =>
    spy.mock.calls.map(([url, init]) => [init?.method, String(url), JSON.parse(String(init?.body))]);

  it("menolak selain application/json", async () => {
    configureHa();
    const spy = mockHa();
    expect((await send(toggle(true), "text/plain")).status).toBe(415);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    "bukan json",
    {},
    { kind: "toggle", camera: "camera.carport", key: "detect", on: true },
    { kind: "toggle", camera: "cam-1", key: "rm", on: true },
    { kind: "ptz", camera: "cam-1", action: "move", argument: "diagonal" },
  ])("menolak perintah tak sah %j", async (body) => {
    configureHa();
    const spy = mockHa();
    expect((await send(body)).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("503 bila HA belum dikonfigurasi", async () => {
    const spy = mockHa();
    const res = await send(toggle(true));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Home Assistant belum dikonfigurasi" });
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    [true, "turn_on"],
    [false, "turn_off"],
  ])("saklar %s → switch/%s", async (on, service) => {
    configureHa();
    const spy = mockHa();
    const res = await send(toggle(on));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(sent(spy)).toEqual([["POST", `${base}/api/services/switch/${service}`, { entity_id: "switch.carport_detect" }]]);
  });

  it("ptz → frigate/ptz", async () => {
    configureHa();
    const spy = mockHa();
    expect((await send({ kind: "ptz", camera: "cam-1", action: "move", argument: "left" })).status).toBe(200);
    expect((await send({ kind: "ptz", camera: "cam-1", action: "stop" })).status).toBe(200);
    expect(sent(spy)).toEqual([
      ["POST", `${base}/api/services/frigate/ptz`, { entity_id: "camera.carport", action: "move", argument: "left" }],
      ["POST", `${base}/api/services/frigate/ptz`, { entity_id: "camera.carport", action: "stop" }],
    ]);
  });

  it.each([401, 500])("status HA %i → 502 tanpa detail", async (status) => {
    configureHa();
    mockHa(status);
    const res = await send(toggle(true));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Perintah ditolak Home Assistant" });
  });

  it("HA tak terjangkau → 502 tanpa detail", async () => {
    configureHa();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED 192.168.1.30"));
    const res = await send(toggle(true));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Home Assistant tidak bisa dihubungi" });
  });
});
