import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "@/proxy";

const match = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("matcher proxy", () => {
  it("semua jalur /api wajib lewat proxy, termasuk yang berakhiran gambar", () => {
    for (const url of [
      "/api/cctv/frigate/api/carport/latest.jpg",
      "/api/cctv/frigate/clips/review/thumb-carport-1.webp",
      "/api/frigate/events/x/thumbnail.jpg",
      "/api/x.png",
      "/api/x.svg",
      "/api/x.ico",
    ])
      expect(match(url), url).toBe(true);
  });
  it("aset statis publik tetap dilewati", () => {
    for (const url of ["/paris-day.jpg", "/le-reve-logo.webp", "/favicon.ico"]) expect(match(url), url).toBe(false);
  });
});
