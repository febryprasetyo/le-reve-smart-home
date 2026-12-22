import "server-only";

// Token HA hanya dibaca di server, tidak pernah dikirim ke browser.
const HA_URL = process.env.HA_URL?.replace(/\/$/, "");
const HA_TOKEN = process.env.HA_TOKEN;

export const haConfigured = Boolean(HA_URL && HA_TOKEN);

export async function haFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!haConfigured) throw new Error("HA_URL / HA_TOKEN belum diatur");
  return fetch(`${HA_URL}${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: `Bearer ${HA_TOKEN}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
}
