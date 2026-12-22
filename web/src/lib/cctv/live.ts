import type { CctvMode } from "./types";

export type LiveTransport = "webrtc" | "hls-native" | "hls-js" | "snapshot";

/** WebRTC hanya untuk jaringan lokal (media tidak lewat tunnel); selain itu HLS, terakhir snapshot. */
export function chooseLiveTransport(o: {
  remote: boolean;
  mode: CctvMode;
  hasFrigate: boolean;
  canWebRTC: boolean;
  canNativeHls: boolean;
  failed: LiveTransport[];
}): LiveTransport {
  if (o.mode !== "frigate" || !o.hasFrigate) return "snapshot";
  if (!o.remote && o.canWebRTC && !o.failed.includes("webrtc")) return "webrtc";
  // Bawaan dulu (iOS Safari). Chrome juga bisa mengaku mendukung HLS, jadi bila gagal tetap coba hls.js.
  if (o.canNativeHls && !o.failed.includes("hls-native")) return "hls-native";
  return o.failed.includes("hls-js") ? "snapshot" : "hls-js";
}

export function canTalk(o: {
  remote: boolean;
  transport: LiveTransport;
  audio: boolean;
  secureContext: boolean;
}): boolean {
  return !o.remote && o.transport === "webrtc" && o.audio && o.secureContext;
}

/** `<id>-<YYYYMMDD-HHmmss>.jpg` dalam WIB. */
export function snapshotFileName(id: string, at: Date): string {
  const wib = new Date(at.getTime() + 7 * 3_600_000).toISOString();
  return `${id}-${wib.slice(0, 10).replaceAll("-", "")}-${wib.slice(11, 19).replaceAll(":", "")}.jpg`;
}
