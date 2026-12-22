import { describe, expect, it } from "vitest";
import { holdFrigate, resolveMode } from "@/lib/cctv/mode";

describe("resolveMode", () => {
  it.each([
    [{ frigateConfigured: true, frigateReachable: true, haConfigured: false }, "frigate"],
    [{ frigateConfigured: true, frigateReachable: false, haConfigured: true }, "ha"],
    [{ frigateConfigured: false, frigateReachable: false, haConfigured: false }, "demo"],
    [{ frigateConfigured: true, frigateReachable: false, haConfigured: false }, "demo"],
  ])("resolveMode %o → %s", (i, m) => expect(resolveMode(i)).toBe(m));
});

describe("holdFrigate", () => {
  type Poll = { mode: "frigate" | "ha" };
  const frigate: Poll = { mode: "frigate" };
  const ha: Poll = { mode: "ha" };
  const start = { status: null as Poll | null, misses: 0 };

  it("muatan pertama dipakai apa adanya", () => expect(holdFrigate(start, ha)).toEqual({ status: ha, misses: 0 }));

  it("satu polling gagal mempertahankan mode frigate, dua berturut-turut tidak", () => {
    const first = holdFrigate(holdFrigate(start, frigate), ha);
    expect(first).toEqual({ status: frigate, misses: 1 });
    expect(holdFrigate(first, ha)).toEqual({ status: ha, misses: 0 });
  });

  it("frigate kembali mengatur ulang hitungan", () => {
    const back = holdFrigate(holdFrigate(holdFrigate(start, frigate), ha), frigate);
    expect(back).toEqual({ status: frigate, misses: 0 });
    expect(holdFrigate(back, ha).status).toBe(frigate);
  });
});
