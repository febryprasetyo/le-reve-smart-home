import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPtzHold, MAX_HOLD_MS, REQUEST_TIMEOUT_MS, TAP_MS, type PtzStep } from "@/lib/cctv/ptz-hold";

describe("createPtzHold", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const flush = () => vi.advanceTimersByTimeAsync(0);
  const setup = (respond: (step: PtzStep) => Promise<string | null> = async () => null) => {
    const sent: string[] = [];
    const signals: AbortSignal[] = [];
    const onError = vi.fn();
    const hold = createPtzHold(
      (step, signal) => {
        sent.push(step.argument ? `${step.action}:${step.argument}` : step.action);
        signals.push(signal);
        return respond(step);
      },
      onError,
    );
    return { hold, sent, signals, onError };
  };
  const stalledMove = (step: PtzStep) =>
    step.action === "stop" ? Promise.resolve(null) : new Promise<string | null>(() => {});

  it("lepas setelah gerak mengirim stop, sekali saja", async () => {
    const { hold, sent } = setup();
    hold.press("move", "left");
    await flush();
    hold.release();
    hold.release();
    await flush();
    expect(sent).toEqual(["move:left", "stop"]);
  });

  it("lepas tanpa tekan tidak mengirim apa pun", async () => {
    const { hold, sent } = setup();
    hold.release();
    hold.unload();
    await flush();
    expect(sent).toEqual([]);
  });

  it("halaman disembunyikan saat bergerak mengirim stop langsung, stop antrean tetap ada", async () => {
    const { hold, sent } = setup(stalledMove);
    hold.press("move", "up");
    await flush();
    hold.unload();
    expect(sent).toEqual(["move:up", "stop"]);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(sent).toEqual(["move:up", "stop", "stop"]);
  });

  it("stop yang masih antre di belakang gerak tetap dikirim langsung saat unload", async () => {
    const { hold, sent } = setup(stalledMove);
    hold.press("move", "up");
    await flush();
    hold.release();
    await flush();
    expect(sent).toEqual(["move:up"]);
    hold.unload();
    expect(sent).toEqual(["move:up", "stop"]);
  });

  it("setelah stop terkirim, unload tidak mengirim lagi", async () => {
    const { hold, sent } = setup();
    hold.press("zoom", "in");
    hold.release();
    await flush();
    hold.unload();
    expect(sent).toEqual(["zoom:in", "stop"]);
  });

  it("gerak macet dibatalkan setelah batas waktu dan stop tetap terkirim", async () => {
    const { hold, sent, signals, onError } = setup(stalledMove);
    hold.press("move", "right");
    await flush();
    hold.release();
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(sent).toEqual(["move:right"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual(["move:right", "stop"]);
    expect(signals[0].aborted).toBe(true);
    expect(onError).toHaveBeenLastCalledWith("Kamera tidak menjawab");
  });

  it("stop yang lambat tidak dibatalkan", async () => {
    const { hold, signals } = setup(() => new Promise<string | null>(() => {}));
    hold.press("move", "right");
    hold.release();
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS * 3);
    expect(signals).toHaveLength(2);
    expect(signals[1].aborted).toBe(false);
  });

  it("tahan terlalu lama menghentikan sendiri", async () => {
    const { hold, sent } = setup();
    hold.press("move", "left");
    await vi.advanceTimersByTimeAsync(MAX_HOLD_MS - 1);
    expect(sent).toEqual(["move:left"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual(["move:left", "stop"]);
  });

  it("ketukan mengirim gerak singkat lalu stop", async () => {
    const { hold, sent } = setup();
    hold.tap("move", "down");
    await vi.advanceTimersByTimeAsync(TAP_MS - 1);
    expect(sent).toEqual(["move:down"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual(["move:down", "stop"]);
  });

  it("timer ketukan tidak melepas tahanan berikutnya", async () => {
    const { hold, sent } = setup();
    hold.tap("move", "down");
    hold.release();
    hold.press("move", "up");
    await vi.advanceTimersByTimeAsync(TAP_MS);
    expect(sent).toEqual(["move:down", "stop", "move:up"]);
  });

  it("preset dikirim sekali; galat diteruskan dan tidak dihapus oleh stop", async () => {
    const { hold, sent, onError } = setup(async (step) => (step.action === "stop" ? null : "gagal"));
    hold.preset("rumah");
    hold.press("move", "left");
    hold.release();
    await flush();
    expect(sent).toEqual(["preset:rumah", "move:left", "stop"]);
    expect(onError).toHaveBeenLastCalledWith("gagal");
  });
});
