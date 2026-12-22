import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb } from "@/lib/db";
import { saveSettings } from "@/lib/config-repo";
import { frigateRequest } from "@/lib/frigate-server";

describe("frigateRequest", () => {
  let tmpDir: string;
  const origDbPath = process.env.LE_REVE_DB_PATH;
  const origSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lereve-cctv-test-"));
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

  it("melempar FRIGATE_DISABLED bila belum dikonfigurasi", async () => {
    await expect(frigateRequest("/api/version")).rejects.toThrow("FRIGATE_DISABLED");
  });

  it("batas waktu hanya sampai header respons diterima", async () => {
    saveSettings({
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
    });
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    await frigateRequest("/api/version", { timeoutMs: 10 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(spy.mock.calls[0][1]?.signal?.aborted).toBe(false);

    spy.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    await expect(frigateRequest("/api/version", { timeoutMs: 10 })).rejects.toThrow("Timeout");
  });

  it("mengirim ke target tervalidasi dengan auth dan tanpa redirect", async () => {
    saveSettings({
      frigate: { enabled: true, url: "http://192.168.1.20:5000", defaultMode: "snapshot" },
      frigateToken: "tok-12345",
    });
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("0.16"));
    await frigateRequest("/api/version", { headers: { Range: "bytes=0-" } });
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toBe("http://192.168.1.20:5000/api/version");
    expect(init?.redirect).toBe("error");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer tok-12345");
    expect(headers.get("Range")).toBe("bytes=0-");
  });
});
