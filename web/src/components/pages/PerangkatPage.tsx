"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Check,
  Fan,
  Lightbulb,
  Minus,
  Play,
  Plus,
  Power,
  Search,
  SlidersHorizontal,
  Wind,
  X,
} from "lucide-react";
import type { DeviceItem, DeviceKind } from "@/lib/config-schema";
import { useConfig } from "@/hooks/ConfigProvider";
import { useHassContext } from "@/hooks/HassProvider";
import type { Hass } from "@/hooks/useHass";
import { fmtAgo, useNow } from "@/lib/format";
import { PageTitle } from "../Shell";
import { PurifierCard } from "../PurifierCard";
import { Dot, Glass, Toggle } from "../ui";

type CategoryId = "all" | "light" | "ac" | "purifier" | "switch" | "script" | "sensor";

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "light", label: "Lampu" },
  { id: "ac", label: "AC" },
  { id: "purifier", label: "Purifier" },
  { id: "switch", label: "Sakelar" },
  { id: "script", label: "Skrip" },
  { id: "sensor", label: "Sensor" },
];

const FAN_LABEL: Record<string, string> = { low: "Low", medium: "Medium", high: "High", auto: "Auto" };
const MODE_LABEL: Record<string, string> = { cool: "Cooling", dry: "Dry", fan_only: "Fan", auto: "Auto", heat: "Heating", off: "Mati" };

function matchesCategory(kind: DeviceKind, cat: CategoryId): boolean {
  if (cat === "all") return kind !== "camera";
  if (cat === "sensor") return kind === "sensor" || kind === "network";
  return kind === cat;
}

function LightItemCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const s = hass.states[device.entityId];
  const on = s?.state === "on";
  const rawBrightness = (s?.attributes as { brightness?: number } | undefined)?.brightness;
  const pct = on ? Math.max(1, Math.round(((rawBrightness ?? 255) / 255) * 100)) : 0;

  const setBrightness = (val: number) => {
    if (val <= 0) {
      void hass.callService("light", "turn_off", { entity_id: device.entityId }, { state: "off", attributes: { brightness: 0 } });
      return;
    }
    void hass.callService(
      "light",
      "turn_on",
      { entity_id: device.entityId, brightness_pct: val },
      { state: "on", attributes: { brightness: Math.round((val / 100) * 255) } },
    );
  };

  const handleToggle = () => {
    if (on) {
      void hass.callService("light", "turn_off", { entity_id: device.entityId }, { state: "off", attributes: { brightness: 0 } });
    } else {
      const targetPct = rawBrightness && rawBrightness > 0 ? Math.round((rawBrightness / 255) * 100) : 80;
      void hass.callService(
        "light",
        "turn_on",
        { entity_id: device.entityId, brightness_pct: targetPct },
        { state: "on", attributes: { brightness: Math.round((targetPct / 100) * 255) } },
      );
    }
  };

  return (
    <Glass
      className={`flex flex-col justify-between gap-4 rounded-[22px] p-4 transition-colors ${
        on ? "border-amber-500/40" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleToggle}
          aria-label={on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`}
          className={`grid size-11 shrink-0 place-items-center rounded-full transition ${
            on ? "bg-amber-400 text-[#1f2433] shadow-sm" : "bg-track text-ink-soft hover:bg-track-strong"
          }`}
        >
          <Lightbulb className="size-5" aria-hidden />
        </button>
        <Toggle on={on} onChange={handleToggle} label={device.name} />
      </div>

      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold text-ink">{device.name}</h3>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-ink-muted">{device.area?.trim() || (s ? (on ? "Menyala" : "Mati") : "Tidak ditemukan")}</span>
          <span className="shrink-0 font-semibold tabular-nums text-ink-soft">{pct}%</span>
        </div>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        aria-label={`Kecerahan ${device.name}`}
        onChange={(e) => setBrightness(Number(e.target.value))}
        className="light-slider w-full"
        style={{ background: `linear-gradient(to right, #b08a4a ${pct}%, rgba(120,102,82,0.22) ${pct}%)` }}
      />
    </Glass>
  );
}

function AcItemCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const s = hass.states[device.entityId];
  const a = (s?.attributes ?? {}) as {
    temperature?: number;
    fan_mode?: string;
    fan_modes?: string[];
    min_temp?: number;
    max_temp?: number;
  };
  const on = Boolean(s) && s.state !== "off" && s.state !== "unavailable";
  const min = a.min_temp ?? 16;
  const max = a.max_temp ?? 30;
  const target = a.temperature ?? 24;
  const fanOptions = ["low", "medium", "high"].filter((m) => !a.fan_modes || a.fan_modes.includes(m));

  const setTemp = (t: number) => {
    const v = Math.min(max, Math.max(min, t));
    void hass.callService("climate", "set_temperature", { entity_id: device.entityId, temperature: v }, { attributes: { temperature: v } });
  };
  const togglePower = () => {
    const mode = on ? "off" : "cool";
    void hass.callService("climate", "set_hvac_mode", { entity_id: device.entityId, hvac_mode: mode }, { state: mode });
  };

  return (
    <Glass className="flex flex-col justify-between gap-4 rounded-[22px] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? "bg-sky-500/15 text-sky-700" : "bg-track text-ink-soft"}`}>
            <Wind className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">{device.name}</h3>
            <p className="truncate text-xs text-ink-muted">
              {s ? (MODE_LABEL[s.state] ?? s.state) : "Tidak ditemukan"}
              {device.area?.trim() ? ` · ${device.area.trim()}` : ""}
            </p>
          </div>
        </div>
        <Toggle on={on} onChange={togglePower} label={on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`} />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-chip-soft px-3 py-2.5">
        <button
          type="button"
          aria-label={`Turunkan suhu ${device.name}`}
          disabled={!on || target <= min}
          onClick={() => setTemp(target - 1)}
          className="grid size-11 place-items-center rounded-full border border-stone-900/12 bg-white text-ink shadow-xs transition hover:bg-amber-50 disabled:opacity-40"
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <div className="text-center">
          <p className="text-2xl font-semibold leading-none tabular-nums text-ink">{target}°C</p>
          {on && a.fan_mode && <p className="mt-1 text-[11px] text-ink-muted">Kipas {FAN_LABEL[a.fan_mode] ?? a.fan_mode}</p>}
        </div>
        <button
          type="button"
          aria-label={`Naikkan suhu ${device.name}`}
          disabled={!on || target >= max}
          onClick={() => setTemp(target + 1)}
          className="grid size-11 place-items-center rounded-full border border-stone-900/12 bg-white text-ink shadow-xs transition hover:bg-amber-50 disabled:opacity-40"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>

      {fanOptions.length > 0 && (
        <div role="radiogroup" aria-label={`Kecepatan kipas ${device.name}`} className="grid grid-cols-3 gap-1 rounded-full bg-track p-1">
          {fanOptions.map((m) => {
            const selected = on && a.fan_mode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!on}
                onClick={() =>
                  void hass.callService("climate", "set_fan_mode", { entity_id: device.entityId, fan_mode: m }, { attributes: { fan_mode: m } })
                }
                className={`flex min-h-10 items-center justify-center gap-1 rounded-full px-2 text-xs font-medium transition disabled:opacity-40 ${
                  selected ? "bg-white font-semibold text-ink shadow-xs" : "text-ink-soft hover:text-ink"
                }`}
              >
                <Fan className="size-3" aria-hidden />
                {FAN_LABEL[m]}
              </button>
            );
          })}
        </div>
      )}
    </Glass>
  );
}

function SwitchItemCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const s = hass.states[device.entityId];
  const on = s?.state === "on";
  const handleToggle = () => {
    const svc = on ? "turn_off" : "turn_on";
    void hass.callService("switch", svc, { entity_id: device.entityId }, { state: on ? "off" : "on" });
  };

  return (
    <Glass className="flex items-center justify-between gap-3 rounded-[22px] p-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={handleToggle}
          aria-label={on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`}
          className={`grid size-11 shrink-0 place-items-center rounded-full transition ${
            on ? "bg-emerald-600 text-white shadow-sm" : "bg-track text-ink-soft hover:bg-track-strong"
          }`}
        >
          <Power className="size-5" aria-hidden />
        </button>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-ink">{device.name}</h3>
          <p className="truncate text-xs text-ink-muted">
            {device.area?.trim() ? `${device.area.trim()} · ` : ""}
            {s ? (on ? "Aktif" : "Mati") : "Tidak ditemukan"}
          </p>
        </div>
      </div>
      <Toggle on={on} onChange={handleToggle} label={device.name} />
    </Glass>
  );
}

function ScriptItemCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const [status, setStatus] = useState<"idle" | "running" | "sent" | "error">("idle");

  const runScript = async () => {
    setStatus("running");
    const ok = await hass.callService("script", "turn_on", { entity_id: device.entityId });
    setStatus(ok ? "sent" : "error");
    setTimeout(() => setStatus("idle"), 2400);
  };

  return (
    <Glass className="flex items-center justify-between gap-3 rounded-[22px] p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-amber-500/15 text-amber-700">
          <Play className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-ink">{device.name}</h3>
          <p className="truncate text-xs text-ink-muted" aria-live="polite">
            {status === "sent"
              ? "Perintah terkirim"
              : status === "error"
                ? "Gagal menjalankan skrip"
                : device.area?.trim() || "Skrip otomasi"}
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={status === "running"}
        onClick={() => {
          void runScript();
        }}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
          status === "sent"
            ? "bg-emerald-600 text-white"
            : status === "error"
              ? "bg-red-600 text-white"
              : "bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-60"
        }`}
      >
        {status === "sent" ? <Check className="size-4" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
        {status === "running" ? "Mengirim..." : status === "sent" ? "Terkirim" : "Jalankan"}
      </button>
    </Glass>
  );
}

function SensorItemCard({ device, hass, now }: { device: DeviceItem; hass: Hass; now: Date | null }) {
  const s = hass.states[device.entityId];
  const unit = typeof s?.attributes?.unit_of_measurement === "string" ? s.attributes.unit_of_measurement : "";
  const isBinary = device.kind === "network" || device.entityId.startsWith("binary_sensor.");
  const binaryOn = s?.state === "on";
  const valueText = !s
    ? "-"
    : isBinary
      ? binaryOn
        ? "Online"
        : "Offline"
      : s.state;

  return (
    <Glass className="flex flex-col justify-between gap-3 rounded-[22px] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-ink">{device.name}</h3>
          <p className="truncate text-xs text-ink-muted">{device.area?.trim() || device.entityId}</p>
        </div>
        {isBinary && s ? (
          <Dot ok={binaryOn} />
        ) : (
          <Activity className="size-4 shrink-0 text-ink-muted" aria-hidden />
        )}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-2xl font-semibold leading-none tabular-nums text-ink">
          {valueText}
          {!isBinary && unit && <span className="ml-1 text-sm font-normal text-ink-muted">{unit}</span>}
        </p>
        {s && now && (
          <span className="shrink-0 text-[11px] tabular-nums text-ink-muted">{fmtAgo(s.last_changed, now)}</span>
        )}
      </div>
    </Glass>
  );
}

export function PerangkatPage() {
  const { config } = useConfig();
  const hass = useHassContext();
  const now = useNow(30_000);
  const [category, setCategory] = useState<CategoryId>("all");
  const [query, setQuery] = useState("");

  const enabledDevices = useMemo(
    () => (config?.devices ?? []).filter((d) => d.enabled && d.kind !== "camera"),
    [config?.devices],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enabledDevices.filter((d) => {
      if (!matchesCategory(d.kind, category)) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.entityId.toLowerCase().includes(q) ||
        (d.area ?? "").toLowerCase().includes(q)
      );
    });
  }, [enabledDevices, category, query]);

  const countFor = (cat: CategoryId) => enabledDevices.filter((d) => matchesCategory(d.kind, cat)).length;

  const lights = filtered.filter((d) => d.kind === "light");
  const acs = filtered.filter((d) => d.kind === "ac");
  const purifiers = filtered.filter((d) => d.kind === "purifier");
  const switches = filtered.filter((d) => d.kind === "switch");
  const scripts = filtered.filter((d) => d.kind === "script");
  const sensors = filtered.filter((d) => d.kind === "sensor" || d.kind === "network");

  return (
    <div className="space-y-5">
      <PageTitle
        title="Perangkat"
        subtitle={`${enabledDevices.length} perangkat & entitas aktif di rumah Anda`}
      />

      <Glass className="flex flex-col gap-3 rounded-[24px] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Filter kategori perangkat"
          className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:pb-0"
        >
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            const total = countFor(c.id);
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(c.id)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? "bg-amber-500 text-white shadow-xs"
                    : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
                }`}
              >
                {c.label}
                <span className={`tabular-nums ${active ? "text-white/90" : "text-ink-muted"}`}>{total}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <label htmlFor="device-search" className="sr-only">
            Cari perangkat
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input
            id="device-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama atau area..."
            className="min-h-11 w-full rounded-full border border-stone-900/12 bg-chip pl-10 pr-10 text-sm text-ink placeholder:text-ink-muted"
          />
          {query && (
            <button
              type="button"
              aria-label="Bersihkan pencarian"
              onClick={() => setQuery("")}
              className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-ink-muted hover:bg-track hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </Glass>

      {enabledDevices.length === 0 ? (
        <Glass className="border-dashed border-stone-900/20 py-14 text-center">
          <SlidersHorizontal className="mx-auto size-9 text-ink-muted" aria-hidden />
          <h2 className="mt-3 text-base font-semibold text-ink">Belum ada perangkat ditambahkan</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">
            Tambahkan lampu, AC, purifier, sakelar, skrip, atau sensor dari Home Assistant melalui menu Pengaturan.
          </p>
          <Link
            href="/pengaturan"
            className="mt-5 inline-flex min-h-11 items-center rounded-full bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-amber-600"
          >
            Buka Pengaturan
          </Link>
        </Glass>
      ) : filtered.length === 0 ? (
        <Glass className="py-12 text-center">
          <p className="text-sm font-medium text-ink">Tidak ada perangkat yang cocok dengan filter.</p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setQuery("");
            }}
            className="mt-3 min-h-11 rounded-full bg-track px-4 py-2 text-xs font-semibold text-ink transition hover:bg-track-strong"
          >
            Tampilkan Semua
          </button>
        </Glass>
      ) : (
        <div className="space-y-6">
          {lights.length > 0 && (
            <section aria-labelledby="sec-lights" className="space-y-3">
              <h2 id="sec-lights" className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                Lampu ({lights.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {lights.map((d) => (
                  <LightItemCard key={d.id} device={d} hass={hass} />
                ))}
              </div>
            </section>
          )}

          {acs.length > 0 && (
            <section aria-labelledby="sec-ac" className="space-y-3">
              <h2 id="sec-ac" className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                AC ({acs.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {acs.map((d) => (
                  <AcItemCard key={d.id} device={d} hass={hass} />
                ))}
              </div>
            </section>
          )}

          {purifiers.length > 0 && (
            <section aria-labelledby="sec-purifier" className="space-y-3">
              <h2 id="sec-purifier" className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                Air Purifier ({purifiers.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {purifiers.map((d) => (
                  <PurifierCard key={d.id} device={d} hass={hass} />
                ))}
              </div>
            </section>
          )}

          {switches.length > 0 && (
            <section aria-labelledby="sec-switch" className="space-y-3">
              <h2 id="sec-switch" className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                Sakelar ({switches.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {switches.map((d) => (
                  <SwitchItemCard key={d.id} device={d} hass={hass} />
                ))}
              </div>
            </section>
          )}

          {scripts.length > 0 && (
            <section aria-labelledby="sec-script" className="space-y-3">
              <h2 id="sec-script" className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                Skrip ({scripts.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {scripts.map((d) => (
                  <ScriptItemCard key={d.id} device={d} hass={hass} />
                ))}
              </div>
            </section>
          )}

          {sensors.length > 0 && (
            <section aria-labelledby="sec-sensor" className="space-y-3">
              <h2 id="sec-sensor" className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                Sensor ({sensors.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sensors.map((d) => (
                  <SensorItemCard key={d.id} device={d} hass={hass} now={now} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
