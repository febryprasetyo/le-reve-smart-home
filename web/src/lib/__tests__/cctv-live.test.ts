import { describe, expect, it } from "vitest";
import { canTalk, chooseLiveTransport, snapshotFileName, type LiveTransport } from "@/lib/cctv/live";

const b = {
  remote: false,
  mode: "frigate" as const,
  hasFrigate: true,
  canWebRTC: true,
  canNativeHls: false,
  failed: [] as LiveTransport[],
};

describe("chooseLiveTransport", () => {
  it("lokal → webrtc", () => expect(chooseLiveTransport(b)).toBe("webrtc"));
  it("remote Chrome → hls-js", () => expect(chooseLiveTransport({ ...b, remote: true })).toBe("hls-js"));
  it("remote iOS → hls-native", () =>
    expect(chooseLiveTransport({ ...b, remote: true, canNativeHls: true })).toBe("hls-native"));
  it("webrtc gagal → hls", () => expect(chooseLiveTransport({ ...b, failed: ["webrtc"] })).toBe("hls-js"));
  it("semua gagal → snapshot", () =>
    expect(chooseLiveTransport({ ...b, failed: ["webrtc", "hls-js"] })).toBe("snapshot"));
  it("hls-native gagal → hls-js → snapshot", () => {
    const ios = { ...b, remote: true, canNativeHls: true };
    expect(chooseLiveTransport({ ...ios, failed: ["hls-native"] })).toBe("hls-js");
    expect(chooseLiveTransport({ ...ios, failed: ["hls-native", "hls-js"] })).toBe("snapshot");
    expect(chooseLiveTransport({ ...b, canNativeHls: true, failed: ["webrtc", "hls-native"] })).toBe("hls-js");
  });
  it("mode ha atau kamera tanpa frigate → snapshot", () => {
    expect(chooseLiveTransport({ ...b, mode: "ha" })).toBe("snapshot");
    expect(chooseLiveTransport({ ...b, hasFrigate: false })).toBe("snapshot");
  });
});

describe("canTalk", () => {
  it("talk hanya lokal + webrtc + audio + secure", () => {
    const ok = { remote: false, transport: "webrtc" as LiveTransport, audio: true, secureContext: true };
    expect(canTalk(ok)).toBe(true);
    expect(canTalk({ ...ok, remote: true })).toBe(false);
    expect(canTalk({ ...ok, transport: "hls-js" })).toBe(false);
    expect(canTalk({ ...ok, audio: false })).toBe(false);
    expect(canTalk({ ...ok, secureContext: false })).toBe(false);
  });
});

describe("snapshotFileName", () => {
  it("memakai waktu WIB", () => {
    expect(snapshotFileName("cam-1", new Date("2026-12-21T18:05:09Z"))).toBe("cam-1-20261222-010509.jpg");
  });
});
