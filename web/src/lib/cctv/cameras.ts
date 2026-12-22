import type { DeviceItem } from "@/lib/config-schema";
import type { CctvCamera } from "./types";

const FRIGATE_CAMERA_REGEX = /^[a-z0-9_]{1,32}$/;

export function camerasFromDevices(devices: DeviceItem[]): CctvCamera[] {
  return devices
    .filter((d) => d.kind === "camera" && d.enabled)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((d) => {
      const frigate = d.meta?.frigateCamera;
      return {
        id: d.id,
        entityId: d.entityId,
        label: d.name,
        frigate: typeof frigate === "string" && FRIGATE_CAMERA_REGEX.test(frigate) ? frigate : null,
        haPrefix: d.entityId.slice(d.entityId.indexOf(".") + 1),
      };
    });
}
