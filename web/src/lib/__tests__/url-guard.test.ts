import { describe, expect, it } from "vitest";
import { validateUpstreamUrl } from "../url-guard";

describe("url-guard", () => {
  it("allows LAN RFC1918, .local, localhost, loopback, and Docker service hostnames", () => {
    const allowed = [
      ["http://192.168.1.10:8123/", "http://192.168.1.10:8123"],
      ["http://10.0.0.5:8123", "http://10.0.0.5:8123"],
      ["http://172.16.0.10:5000///", "http://172.16.0.10:5000"],
      ["http://172.31.255.1:8123", "http://172.31.255.1:8123"],
      ["http://homeassistant.local:8123/", "http://homeassistant.local:8123"],
      ["http://localhost:8123", "http://localhost:8123"],
      ["http://127.0.0.1:5000", "http://127.0.0.1:5000"],
      ["http://[::1]:8123", "http://[::1]:8123"],
      ["http://homeassistant:8123", "http://homeassistant:8123"],
      ["http://frigate:5000/api/", "http://frigate:5000/api"],
      ["https://ha.rumah.example.com/", "https://ha.rumah.example.com"],
    ] as const;

    for (const [input, expected] of allowed) {
      const result = validateUpstreamUrl(input);
      expect(result, `Expected ${input} to be allowed`).toEqual({ ok: true, url: expected });
    }
  });

  it("rejects non-http(s) schemes", () => {
    for (const input of [
      "file:///etc/passwd",
      "ftp://192.168.1.10/files",
      "javascript:alert(1)",
      "data:text/plain,hello",
      "gopher://127.0.0.1:6379/",
    ]) {
      const result = validateUpstreamUrl(input);
      expect(result.ok, `Expected ${input} to be rejected`).toBe(false);
    }
  });

  it("rejects URLs containing credentials or userinfo", () => {
    for (const input of [
      "http://user:pass@192.168.1.10:8123",
      "http://admin@frigate:5000",
      "https://:secret@ha.example.com",
    ]) {
      const result = validateUpstreamUrl(input);
      expect(result.ok, `Expected ${input} to be rejected`).toBe(false);
    }
  });

  it("rejects cloud metadata IPs and link-local addresses", () => {
    for (const input of [
      "http://169.254.169.254/latest/meta-data/",
      "http://169.254.170.2/v2/credentials",
      "http://169.254.0.1",
      "http://2852039166/",
      "http://0xa9fea9fe/",
      "http://[fd00:ec2::254]/latest/meta-data/",
      "http://[fe80::1]:8123",
      "http://[::ffff:169.254.169.254]/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://metadata.google.internal./",
      "http://metadata.goog/",
    ]) {
      const result = validateUpstreamUrl(input);
      expect(result.ok, `Expected ${input} to be rejected`).toBe(false);
    }
  });

  it("rejects control characters, empty strings, and malformed URLs", () => {
    for (const input of [
      "",
      "   ",
      "not-a-url",
      "http://192.168.1.10:8123\r\nX-Injected: 1",
      "http://192.168.1.10:8123\u0000",
      "http://192.168.1.10:99999",
    ]) {
      const result = validateUpstreamUrl(input);
      expect(result.ok, `Expected ${JSON.stringify(input)} to be rejected`).toBe(false);
    }
  });
});
