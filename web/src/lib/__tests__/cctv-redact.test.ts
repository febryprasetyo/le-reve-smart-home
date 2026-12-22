import { describe, expect, it } from "vitest";
import { isRedactedFrigatePath, redactFrigateJson } from "@/lib/cctv/redact";

const cams = ["carport"];

describe("redactFrigateJson", () => {
  it("config hanya memuat bagian aman kamera terdaftar", () => {
    const out = redactFrigateJson(
      "api/config",
      {
        go2rtc: { streams: { carport: ["rtsp://u:p@10.0.0.2/s"] } },
        mqtt: { host: "10.0.0.3", user: "u" },
        cameras: {
          carport: {
            ffmpeg: { inputs: [{ path: "rtsp://u:p@10.0.0.2/s" }] },
            onvif: { host: "10.0.0.2", password: "p" },
            record: { enabled: true },
            objects: { track: ["person"] },
          },
          garasi: { record: { enabled: true } },
        },
      },
      cams,
    );
    expect(out).toEqual({
      cameras: { carport: { record: { enabled: true }, objects: { track: ["person"] } } },
    });
  });
  it("stats tanpa cmdline, URL, dan kamera asing", () => {
    expect(
      redactFrigateJson(
        "api/stats",
        {
          cameras: { carport: { camera_fps: 5 }, garasi: { camera_fps: 5 } },
          cpu_usages: { "1": { cpu: "2.0", cmdline: "ffmpeg -i rtsp://u:p@h/s" } },
          service: { uptime: 1, url: "http://10.0.0.2:5000" },
        },
        cams,
      ),
    ).toEqual({
      cameras: { carport: { camera_fps: 5 } },
      cpu_usages: { "1": { cpu: "2.0" } },
      service: { uptime: 1 },
    });
  });
  it("bentuk tak terduga menjadi kosong", () => {
    const leak = { url: "rtsp://u:p@h/s" };
    expect(redactFrigateJson("api/exports", leak, cams)).toEqual([]);
    expect(redactFrigateJson("api/stats", [leak], cams)).toEqual({});
    expect(redactFrigateJson("api/stats", "rtsp://u:p@h/s", cams)).toEqual({});
  });
  it("daftar ekspor hanya kamera terdaftar", () =>
    expect(redactFrigateJson("api/exports", [{ camera: "carport" }, { camera: "garasi" }], cams)).toEqual([
      { camera: "carport" },
    ]));
});

describe("redactFrigateJson ptz/info", () => {
  const path = "api/carport/ptz/info";
  it("hanya nama preset yang sah", () =>
    expect(
      redactFrigateJson(
        path,
        { name: "carport", features: ["pt"], host: "10.0.0.2", presets: ["rumah", "rtsp://u:p@h/s", 5, "a".repeat(41)] },
        cams,
      ),
    ).toEqual({ presets: ["rumah"] }));
  it.each([undefined, null, "rtsp://u:p@h/s", ["rumah"], { presets: "rumah" }, {}])("bentuk %j menjadi kosong", (body) =>
    expect(redactFrigateJson(path, body, cams)).toEqual({ presets: [] }),
  );
  it("termasuk jalur yang wajib disaring", () => {
    for (const p of [path, "api/config", "api/stats", "api/exports"]) expect(isRedactedFrigatePath(p)).toBe(true);
    expect(isRedactedFrigatePath("api/carport/latest.jpg")).toBe(false);
  });
});
