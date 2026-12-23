import { describe, expect, it } from "vitest";
import { mapEvents } from "@/lib/cctv/events";
import { frigateCommand, mapCameraActivity } from "@/lib/cctv/frigate-state";
import { redactLogLine } from "@/lib/cctv/logs";

describe("mapCameraActivity", () => {
  const raw = {
    carport: {
      motion: true,
      objects: [{ label: "person" }, { label: "person" }, { label: "car" }, {}],
      config: { detect: true, enabled: true, record: false, alerts: true, autotracking: false, notifications: false },
    },
    garasi: { config: { detect: true } },
  };

  it("hanya kamera terdaftar, dengan nama saklar milik perintah", () => {
    expect(mapCameraActivity(raw, ["carport", "taman"])).toEqual({
      carport: {
        toggles: { detect: true, enabled: true, recordings: false, review_alerts: true, ptz_autotracker: false },
        motion: true,
        objects: ["person", "car"],
      },
    });
  });

  it("bentuk tak dikenal tidak melempar", () => {
    expect(mapCameraActivity(null, ["carport"])).toEqual({});
    expect(mapCameraActivity({ carport: 1 }, ["carport"])).toEqual({ carport: { toggles: {}, motion: false, objects: [] } });
  });
});

describe("frigateCommand", () => {
  it("saklar menunggu topik state", () => {
    expect(frigateCommand({ kind: "toggle", camera: "x", key: "review_alerts", on: false }, "carport")).toEqual({
      topic: "carport/review_alerts/set",
      payload: "OFF",
      confirm: "carport/review_alerts/state",
    });
  });

  it.each([
    [{ action: "move", argument: "left" }, "MOVE_LEFT"],
    [{ action: "zoom", argument: "in" }, "ZOOM_IN"],
    [{ action: "preset", argument: "Pintu depan" }, "preset_Pintu depan"],
    [{ action: "stop" }, "STOP"],
  ] as const)("ptz %j → %s", (cmd, payload) => {
    expect(frigateCommand({ kind: "ptz", camera: "x", ...cmd }, "carport")).toEqual({ topic: "carport/ptz", payload });
  });
});

describe("mapEvents", () => {
  const base = { id: "1.5-abc", camera: "carport", label: "person", start_time: 1.5, end_time: null };

  it("memetakan favorit, sub-label, dan skor", () => {
    const [event] = mapEvents(
      [{ ...base, sub_label: ["Budi", 0.9], retain_indefinitely: true, has_clip: true, data: { top_score: 0.8, description: " a " } }],
      ["carport"],
    );
    expect(event).toMatchObject({ subLabel: "Budi", favorite: true, hasClip: true, hasSnapshot: false, score: 0.8, description: "a" });
  });

  it("membuang kamera asing dan id berbahaya", () => {
    expect(mapEvents([{ ...base, camera: "garasi" }, { ...base, id: "../x" }, null], ["carport"])).toEqual([]);
    expect(mapEvents({ error: 1 }, ["carport"])).toEqual([]);
  });
});

describe("redactLogLine", () => {
  it.each([
    ["rtsp://admin:rahasia@192.168.1.9:554/s", "rahasia"],
    ["rtsp://admin:p@ss@192.168.1.9:554/s", "ss@"],
    ['{"password": "rahasia"}', "rahasia"],
    ["mqtt password=rahasia ok", "rahasia"],
    ["Authorization: Bearer rahasia", "rahasia"],
    ["rtsp://admin:ra/hasia@192.168.1.9:554/s", "hasia"],
    ["GET rtsp://10.0.0.2/cam?user=admin&password=rahasia&channel=1", "rahasia"],
  ])("menyamarkan %s", (line, secret) => {
    expect(redactLogLine(line)).not.toContain(secret);
  });

  it("baris biasa tidak berubah", () => {
    const line = "2026-01-01 INFO: http://127.0.0.1:5000/api/version 200";
    expect(redactLogLine(line)).toBe(line);
  });
});
