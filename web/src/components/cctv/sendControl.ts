import type { ControlCmd } from "@/lib/cctv/control";

/** Null bila berhasil; selain itu pesan galat untuk ditampilkan. */
export async function sendControl(cmd: ControlCmd): Promise<string | null> {
  try {
    const res = await fetch("/api/cctv/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cmd),
      // Perintah stop tetap terkirim walau halaman ditinggalkan.
      keepalive: true,
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return body?.error ?? `Perintah gagal (${res.status})`;
  } catch {
    return "Tidak dapat terhubung ke server";
  }
}
