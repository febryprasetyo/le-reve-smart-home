import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { proxy } from "@/proxy";

const remote = (url: string) =>
  proxy(new NextRequest(`http://localhost:3000${url}`, { headers: { host: "rumah.example.com", "cf-connecting-ip": "203.0.113.5" } }));

/** Ukuran PNG dibaca dari header IHDR. */
function pngSize(file: string) {
  const png = fs.readFileSync(path.join(process.cwd(), "public", file));
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

describe("manifest aplikasi", () => {
  it("menunjuk ikon yang ada dengan ukuran yang benar", () => {
    const icons = manifest().icons ?? [];
    for (const icon of icons) expect(pngSize(icon.src), icon.src).toBe(icon.sizes);
    for (const purpose of ["any", "maskable"])
      expect(icons.filter((i) => i.purpose === purpose).map((i) => i.sizes)).toEqual(["192x192", "512x512"]);
  });

  it("terbaca tanpa login dari luar rumah, sedangkan halaman tetap terkunci", () => {
    expect(remote("/manifest.webmanifest").headers.get("location")).toBeNull();
    expect(remote("/").headers.get("location")).toContain("/login");
  });
});
