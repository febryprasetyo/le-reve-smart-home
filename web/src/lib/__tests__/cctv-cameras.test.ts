import { describe, expect, it } from "vitest";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import type { DeviceItem } from "@/lib/config-schema";

const dev = (o: Partial<DeviceItem>): DeviceItem =>
  ({
    id: "1",
    kind: "camera",
    entityId: "camera.carport",
    name: "Carport",
    meta: { frigateCamera: "carport" },
    sortOrder: 0,
    enabled: true,
    ...o,
  }) as DeviceItem;

describe("camerasFromDevices", () => {
  it("petakan kamera aktif", () =>
    expect(camerasFromDevices([dev({})])).toEqual([
      { id: "1", entityId: "camera.carport", label: "Carport", frigate: "carport", haPrefix: "carport" },
    ]));
  it("abaikan non-kamera dan nonaktif", () =>
    expect(camerasFromDevices([dev({ kind: "light" }), dev({ enabled: false })])).toEqual([]));
  it("nama frigate tidak valid jadi null", () =>
    expect(camerasFromDevices([dev({ meta: { frigateCamera: "../x" } })])[0].frigate).toBeNull());
  it("urut menurut sortOrder", () =>
    expect(
      camerasFromDevices([dev({ id: "b", sortOrder: 2 }), dev({ id: "a", sortOrder: 1 })]).map((c) => c.id),
    ).toEqual(["a", "b"]));
});
