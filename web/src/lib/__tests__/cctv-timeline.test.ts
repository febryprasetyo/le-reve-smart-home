import { describe, expect, it } from "vitest";
import {
  adjacentEvent,
  dayRangeWib,
  mediaOffset,
  mergeSegments,
  motionLevels,
  parseRecordings,
  positionToTime,
  previousEventTarget,
  retentionDays,
  snapToRecording,
  vodUrl,
  wallTime,
  wibDate,
  wibTime,
  wibToEpoch,
  wibDateTime,
} from "@/lib/cctv/timeline";

describe("waktu WIB", () => {
  // Brief menulis 1766336400, itu 2025-12-22; nilai 2026 yang benar di bawah.
  it("hari WIB ke epoch", () =>
    expect(dayRangeWib("2026-12-22")).toEqual({ start: 1797872400, end: 1797958800 }));
  it("epoch ke tanggal dan jam WIB", () => {
    expect(wibDate(1797872400)).toBe("2026-12-22");
    expect(wibDate(1797872399)).toBe("2026-12-21");
    expect(wibTime(1797872400)).toBe("00:00:00");
    expect(wibTime(1797958799.9)).toBe("23:59:59");
  });
  it("jam WIB ke epoch", () => {
    expect(wibToEpoch("2026-12-22", "01:02:03")).toBe(1797876123);
    expect(wibToEpoch("2026-12-22", "01:02")).toBe(1797876120);
    expect(wibToEpoch("2026-12-22", "")).toBeNull();
  });
});

describe("segmen", () => {
  it("gabung segmen", () =>
    expect(
      mergeSegments([{ start: 0, end: 10 }, { start: 12, end: 20 }, { start: 40, end: 50 }]),
    ).toEqual([{ start: 0, end: 20 }, { start: 40, end: 50 }]));
  it("mengurutkan tanpa mengubah masukan", () => {
    const input = [{ start: 40, end: 50 }, { start: 0, end: 60 }];
    expect(mergeSegments(input)).toEqual([{ start: 0, end: 60 }]);
    expect(input[0]).toEqual({ start: 40, end: 50 });
  });
  it("membaca respons rekaman", () => {
    expect(
      parseRecordings([{ start_time: 20, end_time: 30 }, { start_time: 1, end_time: 11 }, { start_time: "x" }, null]),
    ).toEqual([{ start: 1, end: 11 }, { start: 20, end: 30 }]);
    expect(parseRecordings({})).toEqual([]);
  });
  it("posisi ke waktu di-clamp", () => {
    const r = { start: 1000, end: 2000 };
    expect(positionToTime(50, 100, r)).toBe(1500);
    expect(positionToTime(-5, 100, r)).toBe(1000);
    expect(positionToTime(150, 100, r)).toBe(2000);
    expect(positionToTime(5, 0, r)).toBe(1000);
  });
});

describe("VOD", () => {
  it("url vod", () =>
    expect(vodUrl("carport", 10.7, 20.2)).toBe("/api/cctv/frigate/vod/carport/start/10/end/21/index.m3u8"));

  // VOD Frigate menyambung rekaman tanpa celah.
  const segs = [{ start: 90, end: 110 }, { start: 200, end: 210 }];
  it("waktu ke detik media melewati celah", () => {
    expect(mediaOffset(segs, 100, 105)).toBe(5);
    expect(mediaOffset(segs, 100, 150)).toBe(10);
    expect(mediaOffset(segs, 100, 204)).toBe(14);
  });
  it("detik media ke waktu", () => {
    expect(wallTime(segs, 100, 5)).toBe(105);
    expect(wallTime(segs, 100, 14)).toBe(204);
    expect(wallTime(segs, 100, 999)).toBe(210);
    expect(wallTime([], 100, 5)).toBe(105);
  });
  it("jam yang masih merekam diteruskan lurus melewati ujung yang diketahui", () => {
    expect(wallTime(segs, 100, 14, true)).toBe(204);
    expect(wallTime(segs, 100, 20, true)).toBe(210);
    expect(wallTime(segs, 100, 35, true)).toBe(225);
    expect(wallTime(segs, 100, 9999, true)).toBe(3700);
  });
  it("menempel ke rekaman sesuai arah", () => {
    const day = [{ start: 100, end: 200 }, { start: 500, end: 600 }];
    expect(snapToRecording(day, 150, 1)).toBe(150);
    expect(snapToRecording(day, 300, 1)).toBe(500);
    expect(snapToRecording(day, 300, -1)).toBe(190);
    expect(snapToRecording(day, 700, 1)).toBeNull();
    expect(snapToRecording(day, 50, -1)).toBeNull();
  });
});

describe("event, gerakan, retensi", () => {
  it("event sebelumnya dan berikutnya", () => {
    const starts = [300, 100, 200];
    expect(adjacentEvent(starts, 200, 1)).toBe(300);
    expect(adjacentEvent(starts, 203, -1)).toBe(100);
    expect(adjacentEvent(starts, 260, -1)).toBe(200);
    expect(adjacentEvent(starts, 300, 1)).toBeNull();
    expect(adjacentEvent(starts, 100, -1)).toBeNull();
  });
  it("event sebelumnya di celah mundur ke rekaman sebelumnya", () => {
    const blocks = [{ start: 100, end: 200 }, { start: 500, end: 600 }];
    // Event 300 ada di celah: mundur ke ujung blok pertama, bukan maju ke 500.
    expect(previousEventTarget([150, 300], 550, blocks)).toBe(190);
    // Dari sana tekan lagi: harus terus mundur.
    expect(previousEventTarget([150, 300], 190, blocks)).toBe(150);
    expect(previousEventTarget([150, 300], 150, blocks)).toBeNull();
    // Event tanpa rekaman sebelumnya dilewati.
    expect(previousEventTarget([50], 550, blocks)).toBeNull();
  });
  it("intensitas gerakan per ember, dinormalkan", () => {
    const raw = [
      { start_time: 0, motion: 10 },
      { start_time: 10, motion: 50 },
      { start_time: 60, motion: 100 },
      { start_time: 500, motion: 9 },
      { start_time: 20, motion: "x" },
    ];
    expect(motionLevels(raw, { start: 0, end: 100 }, 2)).toEqual([0.5, 1]);
    expect(motionLevels(null, { start: 0, end: 100 }, 2)).toEqual([0, 0]);
  });
  it("lama retensi dari konfigurasi", () => {
    const cfg = (record: unknown) => ({ cameras: { carport: { record } } });
    expect(retentionDays(cfg({ retain: { days: 3 } }), "carport")).toBe(3);
    expect(retentionDays(cfg({ continuous: { days: 14 } }), "carport")).toBe(14);
    expect(retentionDays(cfg({ retain: { days: 0 } }), "carport")).toBe(7);
    expect(retentionDays(cfg({}), "carport")).toBe(7);
    expect(retentionDays(null, "carport")).toBe(7);
  });
});

describe("wibDateTime", () => {
  it("selalu WIB apa pun zona waktu mesin", () => {
    const text = wibDateTime(Date.parse("2026-12-22T23:30:00Z") / 1000);
    expect(text).toMatch(/^23 Des 2026.*06[.:]30[.:]00 WIB$/);
  });
});
