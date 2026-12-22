import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb } from "@/lib/db";
import { saveSettings } from "@/lib/config-repo";
import type { DeviceItem } from "@/lib/config-schema";
import {
  isValidFrigateAsset,
  isValidFrigateEventId,
  normalizeFrigateEvent,
  resolveCameraStream,
} from "@/lib/frigate-server";

describe("frigate-server", () => {
  let tmpDir: string;
  const origDbPath = process.env.LE_REVE_DB_PATH;
  const origSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-frigate-test-"));
    process.env.LE_REVE_DB_PATH = path.join(tmpDir, "test.db");
    process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef-test";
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

  it("validates event IDs strictly and rejects traversal or unsafe characters", () => {
    expect(isValidFrigateEventId("1713859200.123456-abc_DEF")).toBe(true);
    expect(isValidFrigateEventId("event-01.jpg")).toBe(true);

    expect(isValidFrigateEventId("")).toBe(false);
    expect(isValidFrigateEventId(".")).toBe(false);
    expect(isValidFrigateEventId("..")).toBe(false);
    expect(isValidFrigateEventId("../secret")).toBe(false);
    expect(isValidFrigateEventId("a/b")).toBe(false);
    expect(isValidFrigateEventId("id?foo=bar")).toBe(false);
    expect(isValidFrigateEventId("id with space")).toBe(false);
  });

  it("whitelists only thumbnail.jpg, snapshot.jpg, and clip.mp4 assets", () => {
    expect(isValidFrigateAsset("thumbnail.jpg")).toBe(true);
    expect(isValidFrigateAsset("snapshot.jpg")).toBe(true);
    expect(isValidFrigateAsset("clip.mp4")).toBe(true);

    expect(isValidFrigateAsset("preview.mp4")).toBe(false);
    expect(isValidFrigateAsset("../config.yml")).toBe(false);
    expect(isValidFrigateAsset("snapshot.png")).toBe(false);
  });

  it("normalizes Frigate events to local proxy asset URLs without leaking internal host", () => {
    const ev = normalizeFrigateEvent({
      id: "1713859200.123456-xyz999",
      camera: "carport",
      label: "person",
      top_score: 0.91,
      start_time: 1713859200,
      end_time: 1713859212,
      has_clip: true,
      has_snapshot: true,
    });

    expect(ev).toEqual({
      id: "1713859200.123456-xyz999",
      camera: "carport",
      label: "person",
      topScore: 0.91,
      startTime: 1713859200,
      endTime: 1713859212,
      hasClip: true,
      hasSnapshot: true,
      thumbnailUrl: "/api/frigate/events/1713859200.123456-xyz999/thumbnail.jpg",
      snapshotUrl: "/api/frigate/events/1713859200.123456-xyz999/snapshot.jpg",
      clipUrl: "/api/frigate/events/1713859200.123456-xyz999/clip.mp4",
    });

    const noClip = normalizeFrigateEvent({
      id: "1713859300.001-abc",
      camera: "teras",
      label: "car",
      data: { top_score: 0.84 },
      start_time: 1713859300,
      end_time: null,
      has_clip: false,
      has_snapshot: true,
    });
    expect(noClip?.topScore).toBe(0.84);
    expect(noClip?.clipUrl).toBeNull();

    // Unsafe event IDs are dropped
    expect(normalizeFrigateEvent({ id: "../evil", camera: "carport", label: "person" })).toBeNull();
  });

  it("falls back automatically from Frigate to Home Assistant when source=auto and Frigate fails", async () => {
    saveSettings({
      ha: { url: "http://192.168.1.10:8123" },
      haToken: "test-ha-token-1234",
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
    });

    const cameraDevice: DeviceItem = {
      id: "cam-1",
      kind: "camera",
      entityId: "camera.carport",
      name: "Carport",
      meta: { source: "auto", frigateCamera: "carport", defaultMode: "snapshot", showOnHome: true },
      sortOrder: 0,
      enabled: true,
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      expect(init?.redirect).toBe("error");
      if (url.includes("192.168.1.20:5000")) {
        return new Response("upstream error", { status: 502 });
      }
      if (url.includes("192.168.1.10:8123/api/camera_proxy/camera.carport")) {
        return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const result = await resolveCameraStream({
      device: cameraDevice,
      mode: "snapshot",
      source: "auto",
    });

    expect(result.actualSource).toBe("ha");
    expect(result.fallback).toBe(true);
    expect(result.response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("uses Frigate directly when source=auto and Frigate succeeds", async () => {
    saveSettings({
      ha: { url: "http://192.168.1.10:8123" },
      haToken: "test-ha-token-1234",
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
    });

    const cameraDevice: DeviceItem = {
      id: "cam-1",
      kind: "camera",
      entityId: "camera.carport",
      name: "Carport",
      meta: { source: "auto", frigateCamera: "carport", defaultMode: "snapshot", showOnHome: true },
      sortOrder: 0,
      enabled: true,
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      expect(init?.redirect).toBe("error");
      expect(url).toBe("http://192.168.1.20:5000/api/carport/latest.jpg");
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      });
    });

    const result = await resolveCameraStream({
      device: cameraDevice,
      mode: "snapshot",
      source: "auto",
    });

    expect(result.actualSource).toBe("frigate");
    expect(result.fallback).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
