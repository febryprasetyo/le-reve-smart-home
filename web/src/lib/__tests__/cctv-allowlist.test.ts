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
