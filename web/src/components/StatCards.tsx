"use client";

import { CloudFog, Sun, Wind } from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import type { DeviceItem } from "@/lib/config-schema";
import { homePurifier } from "@/lib/purifier";
import { useWeather } from "@/hooks/useWeather";
import type { Hass } from "@/hooks/useHass";
import { usePurifier } from "./PurifierCard";
import { Glass, Toggle, Unavailable } from "./ui";

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="h-7 fit:h-5" />;
  const min = Math.min(...values) - 1;
  const max = Math.max(...values) + 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 200},${28 - ((v - min) / (max - min)) * 22}`);
  return (
    <svg viewBox="0 0 200 32" preserveAspectRatio="none" className="h-7 w-full fit:h-5" aria-hidden>
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0284c7" stopOpacity=".28" />
          <stop offset="1" stopColor="#0284c7" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,32 ${pts.join(" ")} 200,32`} fill="url(#spark)" />
      <polyline points={pts.join(" ")} fill="none" stroke="#0284c7" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function HumidityCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const slot = config?.slots.humidity;
  const s = slot?.entityId ? hass.states[slot.entityId] : undefined;
  const v = Number(s?.state);
  const ok = Boolean(s) && Number.isFinite(v);
  const status = !ok ? "" : v > 70 ? "Terlalu lembap" : v < 40 ? "Terlalu kering" : "Ideal";
  const tone = !ok ? "" : v > 70 || v < 40 ? "text-amber-700" : "text-emerald-700";
  const label = slot?.label?.trim() || "RH · Ruangan";

  return (
    <Glass className="flex flex-col justify-between rounded-[22px] p-4 fit:min-h-0 fit:p-3.5">
      <header className="mb-1.5 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Kelembapan</h2>
        {ok && <span className={`truncate text-[11px] font-semibold ${tone}`}>{status}</span>}
      </header>
      {ok ? (
        <>
          <div>
            <p className="text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink">
              {Math.round(v)}
              <span className="ml-0.5 text-base font-normal text-ink-muted">%</span>
            </p>
            <p className="mt-1 truncate text-[11px] text-ink-muted">{label}</p>
          </div>
          <div className="mt-2.5 fit:mt-1.5">
            <Sparkline values={hass.history.humidity} />
          </div>
        </>
      ) : (
        <Unavailable text={slot?.entityId ? "Sensor belum terhubung" : "Sensor belum diatur"} />
      )}
    </Glass>
  );
}

export function PowerCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const powerId = config?.slots.power?.entityId;
  const energyId = config?.slots.energy_today?.entityId;
  const capacityVa = config?.energy.capacityVa ?? 2200;
  const tariffPerKwh = config?.energy.tariffPerKwh ?? 1444.7;

  const s = powerId ? hass.states[powerId] : undefined;
  const w = Number(s?.state);
  const kwh = energyId ? Number(hass.states[energyId]?.state) : Number.NaN;
  const ok = Boolean(s) && Number.isFinite(w);
  const bars = hass.history.power.slice(-10);
  const peak = Math.max(capacityVa * 0.5, ...bars);
  const load = ok ? w / capacityVa : 0;

  return (
    <Glass className="flex flex-col justify-between rounded-[22px] p-4 fit:min-h-0 fit:p-3.5">
      <header className="mb-1.5 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Daya Listrik</h2>
        <span className="truncate text-[11px] tabular-nums text-ink-muted">
          / {capacityVa.toLocaleString("id-ID")} VA
        </span>
      </header>
      {ok ? (
        <>
          <div>
            <p className={`text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${load > 0.8 ? "text-red-700" : "text-amber-800 dark:text-amber-700"}`}>
              {Math.round(w)}
              <span className="ml-1 text-base font-normal opacity-80">W</span>
            </p>
            {Number.isFinite(kwh) && (
              <p className="mt-1 truncate text-[11px] text-ink-muted">
                ≈ Rp{Math.round(kwh * tariffPerKwh).toLocaleString("id-ID")} hari ini
              </p>
            )}
          </div>
          <div className="mt-2.5 fit:mt-1.5 flex h-6 fit:h-4 items-end gap-1" aria-hidden>
            {bars.map((b, i) => (
              <span
                key={i}
                className={`flex-1 rounded-full ${i === bars.length - 1 ? "bg-amber-600" : "bg-amber-500/40"}`}
                style={{ height: `${Math.max(18, (b / peak) * 100)}%` }}
              />
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col justify-center rounded-xl border border-dashed border-stone-900/15 p-2.5 text-center">
          <p className="text-xl font-semibold text-ink-muted">- W</p>
          <Unavailable text={powerId ? "Sensor belum terhubung" : "Watt meter belum diatur"} />
        </div>
      )}
    </Glass>
  );
}

type Level = { label: string; text: string; bar: string; pct: number };

function aqiLevel(v: number): Level {
  const pct = Math.min(100, Math.max(6, (v / 200) * 100));
  if (v <= 50) return { label: "Baik", text: "text-emerald-700", bar: "bg-emerald-600", pct };
  if (v <= 100) return { label: "Sedang", text: "text-amber-700", bar: "bg-amber-500", pct };
  if (v <= 150) return { label: "Sensitif", text: "text-orange-700", bar: "bg-orange-500", pct };
  return { label: "Tidak Sehat", text: "text-red-700", bar: "bg-red-600", pct };
}

function pm25Level(v: number): Level {
  const pct = Math.min(100, Math.max(6, (v / 75) * 100));
  if (v <= 15) return { label: "Baik", text: "text-emerald-700", bar: "bg-emerald-600", pct };
  if (v <= 35) return { label: "Sedang", text: "text-amber-700", bar: "bg-amber-500", pct };
  if (v <= 55) return { label: "Sensitif", text: "text-orange-700", bar: "bg-orange-500", pct };
  return { label: "Tinggi", text: "text-red-700", bar: "bg-red-600", pct };
}

function uvLevel(v: number): Level {
  const pct = Math.min(100, Math.max(6, (v / 11) * 100));
  if (v < 3) return { label: "Rendah", text: "text-emerald-700", bar: "bg-emerald-600", pct };
  if (v < 6) return { label: "Sedang", text: "text-amber-700", bar: "bg-amber-500", pct };
  if (v < 8) return { label: "Tinggi", text: "text-orange-700", bar: "bg-orange-500", pct };
  if (v < 11) return { label: "Sgt Tinggi", text: "text-red-700", bar: "bg-red-600", pct };
  return { label: "Ekstrem", text: "text-fuchsia-700", bar: "bg-fuchsia-600", pct };
}

/** Kontrol ringkas purifier di kepala kartu Kualitas Udara; kontrol lengkap ada di halaman Perangkat. */
function PurifierQuickControl({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const p = usePurifier(device, hass);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <div className="min-w-0 text-right">
        <p className="truncate text-xs font-semibold leading-tight text-ink">{device.name}</p>
        <p className="truncate text-[11px] leading-tight text-ink-muted">
          {p.shortStatus}
          {p.air && (
            <>
              {" · ruangan "}
              <strong className={`font-semibold ${p.air.text}`}>{p.air.label}</strong>
            </>
          )}
        </p>
      </div>
      <Toggle on={p.on} disabled={!p.online} onChange={p.togglePower} label={p.on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`} />
    </div>
  );
}

/** `stacked`: daftar tiga baris untuk kolom sempit di samping kartu Purifier. */
export function AirQualityCard({ hass, stacked = false }: { hass: Hass; stacked?: boolean }) {
  const { config } = useConfig();
  // Kontrol ringkas hanya muncul bila purifier tidak punya kartu sendiri di Beranda.
  const home = homePurifier(config?.devices ?? []);
  const purifier = home && !home.replacesPower ? home.device : null;
  const { data, error, loading } = useWeather();
  const air = data?.air ?? null;
  const aqi = air?.aqi ?? null;
  const pm25 = air?.pm25 ?? null;
  const uv = air?.uv ?? null;

  const advice =
    (aqi !== null && aqi > 150) || (pm25 !== null && pm25 > 55)
      ? { text: "Gunakan masker di luar", tone: "text-red-700" }
      : uv !== null && uv >= 6
        ? { text: "Gunakan tabir surya", tone: "text-amber-700" }
        : aqi !== null && aqi > 100
          ? { text: "Batasi aktivitas luar", tone: "text-orange-700" }
          : aqi !== null || pm25 !== null || uv !== null
            ? { text: "Aman beraktivitas", tone: "text-emerald-700" }
            : loading
              ? { text: "Memuat...", tone: "text-ink-muted" }
              : error
                ? { text: "Tidak tersedia", tone: "text-ink-muted" }
                : null;

  const items = [
    {
      title: "AQI",
      Icon: Wind,
      value: aqi !== null ? String(Math.round(aqi)) : "-",
      unit: "US AQI",
      level: aqi !== null ? aqiLevel(aqi) : null,
    },
    {
      title: "PM2.5",
      Icon: CloudFog,
      value: pm25 !== null ? String(Math.round(pm25)) : "-",
      unit: "µg/m³",
      level: pm25 !== null ? pm25Level(pm25) : null,
    },
    {
      title: "Indeks UV",
      Icon: Sun,
      value: uv !== null ? uv.toFixed(1) : "-",
      unit: "/ 11",
      level: uv !== null ? uvLevel(uv) : null,
    },
  ];

  if (stacked) {
    return (
      <Glass className="@container flex flex-col justify-between rounded-[22px] p-4 fit:min-h-0 fit:p-3.5">
        <header className="mb-1.5 flex items-center justify-between gap-2 fit-short:mb-0.5">
          <h2 className="shrink-0 text-[15px] font-semibold text-ink">Kualitas Udara</h2>
          {advice && <span className={`truncate text-[11px] font-semibold @max-[13rem]:hidden ${advice.tone}`}>{advice.text}</span>}
        </header>
        <ul className="divide-y divide-stone-900/10">
          {items.map(({ title, Icon, value, unit, level }) => (
            <li key={title} className="flex min-h-9 items-center gap-1.5 fit-short:min-h-6">
              <Icon className="size-3.5 shrink-0 text-ink-soft" aria-hidden />
              <span className="shrink-0 text-[11px] text-ink-soft">{title}</span>
              <span className="ml-auto text-base font-semibold leading-none tabular-nums text-ink fit-short:text-sm">{value}</span>
              <span className="text-[10px] text-ink-muted @max-[13rem]:hidden">{unit}</span>
              {level && <span className={`w-14 shrink-0 truncate text-right text-[10px] font-semibold ${level.text}`}>{level.label}</span>}
            </li>
          ))}
        </ul>
      </Glass>
    );
  }

  return (
    <Glass className="rounded-[22px] p-4 fit:p-3.5">
      <header className="mb-2.5 flex items-center justify-between gap-2">
        {purifier ? (
          <>
            <div className="min-w-0 shrink-0">
              <h2 className="text-[15px] font-semibold leading-tight text-ink">Kualitas Udara</h2>
              {advice && <p className={`text-[11px] font-semibold leading-tight ${advice.tone}`}>{advice.text}</p>}
            </div>
            <PurifierQuickControl device={purifier} hass={hass} />
          </>
        ) : (
          <>
            <h2 className="text-[15px] font-semibold text-ink">Kualitas Udara</h2>
            {advice && <span className={`truncate text-[11px] font-semibold ${advice.tone}`}>{advice.text}</span>}
          </>
        )}
      </header>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {items.map(({ title, Icon, value, unit, level }) => (
          <li key={title} className="rounded-xl border border-stone-900/10 bg-chip-soft/75 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5 text-[11px] text-ink-soft">
                <Icon className="size-3.5 shrink-0" aria-hidden />
                {title}
              </span>
              {level && <span className={`truncate text-[10px] font-semibold ${level.text}`}>{level.label}</span>}
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-lg font-semibold leading-none tabular-nums text-ink">{value}</span>
              <span className="text-[10px] text-ink-muted">{unit}</span>
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-stone-900/10" aria-hidden>
              <span
                className={`block h-full rounded-full ${level?.bar ?? "bg-stone-400/40"}`}
                style={{ width: `${level?.pct ?? 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Glass>
  );
}
