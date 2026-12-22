import { describe, expect, it } from "vitest";
import { resolveMode } from "@/lib/cctv/mode";

describe("resolveMode", () => {
  it.each([
    [{ frigateConfigured: true, frigateReachable: true, haConfigured: false }, "frigate"],
    [{ frigateConfigured: true, frigateReachable: false, haConfigured: true }, "ha"],
    [{ frigateConfigured: false, frigateReachable: false, haConfigured: false }, "demo"],
    [{ frigateConfigured: true, frigateReachable: false, haConfigured: false }, "demo"],
  ])("resolveMode %o → %s", (i, m) => expect(resolveMode(i)).toBe(m));
});
