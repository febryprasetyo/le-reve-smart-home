import { describe, expect, it } from "vitest";
import { isAllowedFrigatePath, scopeFrigateQuery } from "@/lib/cctv/allowlist";

const cams = ["carport"];

describe("isAllowedFrigatePath", () => {
  it("izinkan pola", () => {
    for (const p of [
      "api/carport/latest.jpg",
      "api/review",
      "api/review/summary",
      "api/review/activity/motion",
      "api/carport/recordings/summary",
      "api/carport/recordings",
      "api/exports",
      "exports/carport_1766400000.mp4",
      "api/stats",
      "api/config",
      "api/version",
      "clips/review/thumb-carport-1766400000.1-abc.webp",
      "vod/carport/start/1766400000/end/1766403600/index.m3u8",
    ])
      expect(isAllowedFrigatePath(p.split("/"), cams), p).toBe(true);
  });
  it("tolak kamera asing", () => {
    expect(isAllowedFrigatePath(["api", "garasi", "latest.jpg"], cams)).toBe(false);
    expect(isAllowedFrigatePath(["vod", "garasi", "start", "1", "end", "2", "index.m3u8"], cams)).toBe(false);
  });
  it("tolak traversal dan encoding", () => {
    for (const s of [
      ["api", "..", "config"],
      ["api", "%2e%2e", "x"],
      ["api", "carport%2Flatest.jpg"],
      ["api\\config"],
      ["api", "", "stats"],
      ["exports", "..%5Cx.mp4"],
      ["clips", "review", ".."],
    ])
      expect(isAllowedFrigatePath(s, cams), s.join("/")).toBe(false);
  });
  it("tolak endpoint di luar daftar", () => {
    expect(isAllowedFrigatePath(["api", "restart"], cams)).toBe(false);
    expect(isAllowedFrigatePath(["api", "config", "save"], cams)).toBe(false);
    expect(isAllowedFrigatePath(["exports", "a.yml"], cams)).toBe(false);
    expect(isAllowedFrigatePath(["vod", "carport", "start", "x", "end", "2", "a.ts"], cams)).toBe(false);
  });
});

describe("berkas ekspor dan thumbnail", () => {
  const allowed = (p: string, c: string[]) => isAllowedFrigatePath(p.split("/"), c);
  it("wajib berawalan kamera terdaftar", () => {
    for (const p of ["exports/garage_x.mp4", "exports/carport.mp4", "exports/carportx_1.mp4"])
      expect(allowed(p, cams), p).toBe(false);
    for (const p of ["clips/review/thumb-garage-1-a.webp", "clips/review/thumb-carport_2-1-a.webp", "clips/review/carport-1.webp"])
      expect(allowed(p, cams), p).toBe(false);
  });
  it("nama kamera yang saling berawalan", () => {
    expect(allowed("exports/front_door_x.mp4", ["front", "front_door"])).toBe(true);
    expect(allowed("clips/review/thumb-front_door-1-a.webp", ["front"])).toBe(false);
    expect(allowed("clips/review/thumb-front_door-1-a.webp", ["front", "front_door"])).toBe(true);
  });
});

describe("scopeFrigateQuery", () => {
  const two = ["carport", "teras"];
  const get = (s: string, q: string) => scopeFrigateQuery(s.split("/"), q, two);
  it("batasi review ke kamera terdaftar", () => {
    expect(new URLSearchParams(get("api/review", "?limit=5")!).get("cameras")).toBe("carport,teras");
    expect(new URLSearchParams(get("api/review/summary", "?cameras=all")!).get("cameras")).toBe("carport,teras");
    expect(new URLSearchParams(get("api/review/activity/motion", "?cameras=teras,garasi")!).get("cameras")).toBe("teras");
  });
  it("null bila tidak ada kamera yang boleh", () => {
    expect(get("api/review", "?cameras=garasi")).toBeNull();
    expect(scopeFrigateQuery(["api", "review"], "", [])).toBeNull();
  });
  it("teruskan query endpoint lain apa adanya", () =>
    expect(get("api/carport/recordings", "?after=1&before=2")).toBe("?after=1&before=2"));
});

describe("isAllowedFrigatePath ptz/info", () => {
  const allowed = (path: string) => isAllowedFrigatePath(path.split("/"), ["carport"]);
  it("hanya kamera terdaftar, jalur persis", () => {
    expect(allowed("api/carport/ptz/info")).toBe(true);
    for (const path of [
      "api/garasi/ptz/info",
      "api/carport/ptz",
      "api/carport/ptz/info/x",
      "api/carport/ptz/move",
      "api/carport/info/ptz",
      "vod/carport/ptz/info",
    ]) {
      expect(allowed(path)).toBe(false);
    }
  });
});
