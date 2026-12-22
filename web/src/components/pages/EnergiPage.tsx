"use client";

import { useHassContext } from "@/hooks/HassProvider";
import { ENTITIES } from "@/lib/entities";
import { PageTitle } from "../Shell";
import { CardTitle, Glass } from "../ui";

const rupiah = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;

function Stat({ label, value, hint, tone = "text-ink" }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <Glass>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums sm:text-4xl ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-soft sm:text-sm">{hint}</p>}
    </Glass>
  );
}

function SetupGuide() {
  return (
    <Glass className="border-dashed border-stone-900/20">
      <CardTitle>Watt meter belum dipasang</CardTitle>
      <p className="mb-4 max-w-2xl text-sm text-ink-soft">
        Halaman ini aktif otomatis setelah sensor daya rumah tersedia di Home Assistant. Langkahnya:
      </p>
      <ol className="max-w-2xl list-decimal space-y-2 pl-5 text-sm text-ink-soft">
        <li>Pasang watt meter di panel listrik, misalnya Shelly EM, Tuya energy meter, atau PZEM-004T dengan ESPHome.</li>
        <li>
          Pastikan muncul entity daya (W) di HA, lalu isi{" "}
          <code className="rounded bg-stone-900/8 px-1.5 text-ink">power.id</code> di{" "}
          <code className="rounded bg-stone-900/8 px-1.5 text-ink">src/lib/entities.ts</code>.
        </li>
        <li>
          Buat helper <b>Utility Meter</b> harian dari sensor energi (kWh), lalu isi{" "}
          <code className="rounded bg-stone-900/8 px-1.5 text-ink">energyToday.id</code>.
        </li>
        <li>
          Sesuaikan <code className="rounded bg-stone-900/8 px-1.5 text-ink">capacityVa</code> dan{" "}
          <code className="rounded bg-stone-900/8 px-1.5 text-ink">tariffPerKwh</code> dengan daya dan tarif PLN rumah Anda.
        </li>
      </ol>
    </Glass>
  );
}

export function EnergiPage() {
  const hass = useHassContext();
  const { id, capacityVa, tariffPerKwh } = ENTITIES.power;
  const w = Number(hass.states[id]?.state);
  const kwh = Number(hass.states[ENTITIES.energyToday.id]?.state);
  const hasPower = Boolean(hass.states[id]) && Number.isFinite(w);
  const hasKwh = Boolean(hass.states[ENTITIES.energyToday.id]) && Number.isFinite(kwh);
  const load = hasPower ? w / capacityVa : 0;
  const samples = hass.history.power;
  const peak = Math.max(capacityVa * 0.5, ...samples);

  return (
    <div className="space-y-5">
      <PageTitle title="Energi" subtitle={`Daya terpasang ${capacityVa.toLocaleString("id-ID")} VA · tarif ${rupiah(tariffPerKwh)}/kWh`} />

      {!hasPower ? (
        <SetupGuide />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
            <Stat
              label="Daya sekarang"
              value={`${Math.round(w)} W`}
              hint={`${Math.round(load * 100)}% dari kapasitas`}
              tone={load > 0.8 ? "text-red-700" : "text-amber-700"}
            />
            <Stat
              label="Pemakaian hari ini"
              value={hasKwh ? `${kwh.toLocaleString("id-ID")} kWh` : "-"}
              hint={hasKwh ? undefined : "Helper Utility Meter belum ada"}
            />
            <Stat label="Biaya hari ini" value={hasKwh ? rupiah(kwh * tariffPerKwh) : "-"} hint="Perkiraan, belum termasuk pajak" />
            <Stat
              label="Perkiraan sebulan"
              value={hasKwh ? rupiah(kwh * tariffPerKwh * 30) : "-"}
              hint="Jika pemakaian seperti hari ini"
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-12">
            <Glass className="xl:col-span-8">
              <CardTitle right={<span className="text-sm text-ink-muted">sejak halaman dibuka</span>}>Riwayat Daya</CardTitle>
              <p className="sr-only">Grafik daya listrik terbaru, {samples.length} pembacaan.</p>
              <div className="flex h-56 items-end gap-1.5" aria-hidden>
                {samples.map((s, i) => (
                  <span
                    key={i}
                    title={`${Math.round(s)} W`}
                    className={`flex-1 rounded-t-lg ${
                      s / capacityVa > 0.8 ? "bg-red-600" : i === samples.length - 1 ? "bg-amber-600" : "bg-amber-500/45"
                    }`}
                    style={{ height: `${Math.max(4, (s / peak) * 100)}%` }}
                  />
                ))}
              </div>
              <p className="mt-3 text-xs text-ink-muted">
                Satu batang = satu pembacaan (tiap 3 detik). Untuk riwayat harian/bulanan, pakai Energy dashboard di Home Assistant.
              </p>
            </Glass>

            <Glass className="xl:col-span-4">
              <CardTitle>Beban Listrik</CardTitle>
              <div className="h-4 overflow-hidden rounded-full bg-stone-900/10">
                <div
                  className={`h-full rounded-full transition-all ${
                    load > 0.8 ? "bg-red-600" : load > 0.6 ? "bg-amber-500" : "bg-emerald-600"
                  }`}
                  style={{ width: `${Math.min(100, load * 100)}%` }}
                />
              </div>
              <p className="mt-2 flex justify-between text-xs text-ink-muted">
                <span>0 W</span>
                <span>{capacityVa.toLocaleString("id-ID")} VA</span>
              </p>
              <p className="mt-4 text-sm text-ink-soft">
                {load > 0.8
                  ? "Beban mendekati batas MCB. Matikan perangkat besar agar listrik tidak turun (njeglek)."
                  : load > 0.6
                    ? "Beban cukup tinggi. Hindari menyalakan perangkat besar bersamaan."
                    : "Beban aman."}
              </p>
            </Glass>
          </div>
        </>
      )}
    </div>
  );
}
