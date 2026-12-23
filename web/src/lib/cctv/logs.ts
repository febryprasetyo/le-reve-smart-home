export const LOG_SERVICES = ["frigate", "go2rtc", "nginx"] as const;
export type LogService = (typeof LOG_SERVICES)[number];

/** Log Frigate sering memuat URL RTSP lengkap dengan kata sandi kamera. */
export function redactLogLine(line: string): string {
  return line
    // Sampai "@" terakhir: kata sandi kamera boleh berisi "/" atau "@".
    .replace(/:\/\/\S*@/g, "://***@")
    .replace(/((?:password|passwd|pwd|token|secret|api_?key)["']?\s*[=:]\s*["']?)[^\s"',&}]+/gi, "$1***")
    .replace(/(Bearer\s+)\S+/gi, "$1***");
}
