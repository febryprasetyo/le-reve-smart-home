import { describe, expect, it } from "vitest";
import { formatUptime, mapStats } from "@/lib/cctv/stats";

describe("mapStats", () => {
  it("petakan stats (format cameras)", () => {
    expect(mapStats({ service: { uptime: 3600, storage: { "/media/frigate/recordings": { used: 1000, total: 4000 } } }, detectors: { coral: { inference_speed: 8.5 } }, cameras: { carport: { camera_fps: 5, detection_fps: 1.2 } } }, "0.16.0"))
      .toEqual({ version: "0.16.0", uptimeSec: 3600, detectors: [{ name: "coral", inferenceMs: 8.5 }], cameras: [{ name: "carport", cameraFps: 5, detectFps: 1.2, online: true }], storage: { usedMb: 1000, totalMb: 4000 } });
  });
  it("format lama: kamera di root", () =>
    expect(mapStats({ carport: { camera_fps: 0, detection_fps: 0 } }, null).cameras).toEqual([{ name: "carport", cameraFps: 0, detectFps: 0, online: false }]));
  it("cacat → aman", () =>
    expect(mapStats(null, null)).toEqual({ version: null, uptimeSec: 0, detectors: [], cameras: [], storage: null }));
  it("versi service didahulukan dan skipped fps dibawa", () => {
    const out = mapStats({ service: { version: "0.16.1" }, cameras: { carport: { camera_fps: 5, skipped_fps: 0.4 } } }, "0.16.0");
    expect(out.version).toBe("0.16.1");
    expect(out.cameras[0].skippedFps).toBe(0.4);
  });
  it("abaikan entri root yang bukan kamera", () =>
    expect(mapStats({ detection_fps: 2, detectors: {}, service: {}, cpu_usages: { "1": { cpu: "2" } } }, null).cameras).toEqual([]));
  it("penyimpanan tanpa total dianggap tidak ada", () =>
    expect(mapStats({ service: { storage: { "/media/frigate/recordings": { used: 1, total: 0 } } } }, null).storage).toBeNull());
});

describe("formatUptime", () => {
  it.each([
    [3 * 86400 + 4 * 3600 + 120, "3 hari 4 jam"],
    [2 * 86400, "2 hari"],
    [4 * 3600 + 5 * 60, "4 jam 5 menit"],
    [3600, "1 jam"],
    [300, "5 menit"],
    [20, "kurang dari 1 menit"],
  ])("%i detik → %s", (sec, text) => expect(formatUptime(sec)).toBe(text));
});
