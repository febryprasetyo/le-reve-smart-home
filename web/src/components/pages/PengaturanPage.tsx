"use client";

import { useHassContext } from "@/hooks/HassProvider";
import { ENTITIES } from "@/lib/entities";
import { PageTitle } from "../Shell";
import { CardTitle, Dot, Glass } from "../ui";

type Row = { group: string; name: string; id: string };

function entityRows(): Row[] {
  const e = ENTITIES;
  return [
    ...e.lights.map((l) => ({ group: "Lampu", name: l.name, id: l.id })),
    { group: "Iklim", name: e.ac.name, id: e.ac.id },
    { group: "Iklim", name: "Kelembapan", id: e.humidity.id },
    ...e.cameras.map((c) => ({ group: "CCTV", name: c.name, id: c.id })),
    { group: "CCTV", name: "Deteksi orang", id: e.person.id },
    { group: "Energi", name: "Daya (W)", id: e.power.id },
    { group: "Energi", name: "Energi hari ini", id: e.energyToday.id },
    { group: "Keamanan", name: "Alarm", id: e.security.id },
    ...Object.entries(e.prayer).map(([n, id]) => ({ group: "Jadwal", name: `Sholat ${n}`, id })),
    { group: "Jadwal", name: "Kalender", id: e.calendar.id },
    ...e.network.map((n) => ({ group: "Jaringan", name: n.name, id: n.id })),
    { group: "Jaringan", name: "Internet download", id: e.internetSpeed.download },
    { group: "Jaringan", name: "Internet upload", id: e.internetSpeed.upload },
    { group: "Jaringan", name: "Perangkat Wi-Fi", id: e.wifiDevices.id },
  ];
}

export function PengaturanPage() {
  const hass = useHassContext();
  const rows = entityRows();
  const found = rows.filter((r) => hass.states[r.id]).length;
  const groups = [...new Set(rows.map((r) => r.group))];
  const demo = hass.mode === "demo";

  return (
    <div className="space-y-5">
      <PageTitle title="Pengaturan" subtitle="Status koneksi dan pemetaan entity Home Assistant" />

      <div className="grid gap-5 md:grid-cols-3">
        <Glass>
          <CardTitle>Koneksi</CardTitle>
          <p className="flex items-center gap-2 text-lg font-semibold text-ink">
            <Dot ok={!hass.error} />
            {hass.error ? "Terputus" : demo ? "Mode Demo" : "Terhubung"}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {demo ? "HA_URL / HA_TOKEN belum diisi, data yang tampil adalah contoh." : "Data diambil dari Home Assistant tiap 3 detik."}
          </p>
        </Glass>
        <Glass>
          <CardTitle>Entity Ditemukan</CardTitle>
          <p className="text-4xl font-semibold tabular-nums text-ink">
            {found}
            <span className="text-xl text-ink-muted"> / {rows.length}</span>
          </p>
          <p className="mt-1 text-sm text-ink-muted">Entity yang belum ada tampil &quot;belum terhubung&quot; di dashboard.</p>
        </Glass>
        <Glass>
          <CardTitle>Cara Mengubah</CardTitle>
          <ul className="space-y-1.5 text-sm text-ink-soft">
            <li>
              Koneksi: <code className="rounded bg-stone-900/8 px-1.5 text-ink">.env.local</code>
            </li>
            <li>
              Entity: <code className="rounded bg-stone-900/8 px-1.5 text-ink">src/lib/entities.ts</code>
            </li>
            <li className="text-ink-muted">Jalankan ulang server setelah mengubah .env.local.</li>
          </ul>
        </Glass>
      </div>

      <Glass>
        <CardTitle>Pemetaan Entity</CardTitle>
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <section key={g}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">{g}</h3>
              <ul className="divide-y divide-stone-900/10">
                {rows
                  .filter((r) => r.group === g)
                  .map((r) => {
                    const s = hass.states[r.id];
                    return (
                      <li key={r.id} className="flex items-center gap-3 py-2">
                        <Dot ok={Boolean(s)} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-ink">{r.name}</span>
                          <span className="block truncate font-mono text-xs text-ink-muted" title={r.id}>
                            {r.id}
                          </span>
                        </span>
                        <span className="max-w-24 truncate text-right text-xs text-ink-soft">{s ? s.state : "tidak ada"}</span>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
        </div>
      </Glass>

      <Glass>
        <CardTitle>Keamanan</CardTitle>
        <p className="max-w-3xl text-sm text-ink-soft">
          Dashboard ini belum memakai login. Siapa pun yang bisa membuka halamannya bisa mengendalikan lampu dan AC. Jangan buka ke
          internet; untuk akses dari luar rumah pakai VPN seperti Tailscale atau WireGuard. Token HA hanya disimpan di server dan tidak
          dikirim ke browser.
        </p>
      </Glass>
    </div>
  );
}
