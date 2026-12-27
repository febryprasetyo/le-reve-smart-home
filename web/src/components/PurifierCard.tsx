"use client";

import { Fan, Filter, Lock, Sparkles, Timer, Wind } from "lucide-react";
import type { DeviceItem } from "@/lib/config-schema";
import type { HassEntity } from "@/lib/entities";
import type { Hass } from "@/hooks/useHass";
import { activeMode, airLevel, purifierModes, readPurifierMeta, timerLabel } from "@/lib/purifier";
import { Glass, Toggle } from "./ui";

const FILTER_LOW_PCT = 10;
const isOnline = (state: string | undefined) => state !== undefined && state !== "unavailable" && state !== "unknown";

/** Status dan perintah purifier, dipakai bersama oleh kartu Perangkat dan kontrol ringkas di Beranda. */
export function usePurifier(device: DeviceItem, hass: Hass) {
  const s = hass.states[device.entityId];
  const a = (s?.attributes ?? {}) as { percentage?: number | null; percentage_step?: number };
  const meta = readPurifierMeta(device.meta);
  const online = isOnline(s?.state);
  const on = online && s?.state === "on";
  const modes = purifierModes(a.percentage_step);
  const mode = on ? activeMode(modes, a.percentage) : null;
  const companion = (id: string | undefined) => {
    const c = id ? hass.states[id] : undefined;
    return c && isOnline(c.state) ? c : undefined;
  };

  const toggleCompanion = (c: HassEntity | undefined) => {
    if (!c) return;
    const next = c.state === "on" ? "off" : "on";
    void hass.callService("switch", `turn_${next}`, { entity_id: c.entity_id }, { state: next });
  };

  const filter = online ? companion(meta.filterEntity) : undefined;
  const timer = companion(meta.timerEntity);
  const uv = companion(meta.uvEntity);
  const childLock = companion(meta.childLockEntity);

  return {
    online,
    on,
    modes,
    mode,
    shortStatus: !s ? "Tidak ditemukan" : !online ? "Tidak terhubung" : on ? (mode?.label ?? "Menyala") : "Mati",
    air: online ? airLevel(companion(meta.airQualityEntity)?.state) : null,
    filterPct: filter ? Number(filter.state) : Number.NaN,
    timer,
    timerOptions: Array.isArray(timer?.attributes.options) ? (timer.attributes.options as string[]) : [],
    uv,
    childLock,
    meta,
    togglePower: () => {
      void hass.callService("fan", on ? "turn_off" : "turn_on", { entity_id: device.entityId }, { state: on ? "off" : "on" });
    },
    setMode: (percentage: number) => {
      void hass.callService("fan", "set_percentage", { entity_id: device.entityId, percentage }, { attributes: { percentage } });
    },
    setTimer: (option: string) => {
      if (timer) void hass.callService("select", "select_option", { entity_id: timer.entity_id, option }, { state: option });
    },
    toggleUv: () => toggleCompanion(uv),
    toggleChildLock: () => toggleCompanion(childLock),
  };
}

type Purifier = ReturnType<typeof usePurifier>;

// Kartu Beranda bisa hanya selebar 226px (layar 1280px), jadi ukurannya mengikuti lebar kartu.
const COMPACT_MODE = "min-h-7 flex-auto text-[10px] @min-[17rem]:min-h-8.5 @min-[17rem]:flex-1 @min-[17rem]:text-xs";
const COMPACT_CHIP = "min-h-7 flex-auto gap-1 px-1.5 text-[10px] @min-[17rem]:min-h-8.5 @min-[17rem]:gap-1.5 @min-[17rem]:text-xs";

const chipCls = (active: boolean, compact = false) =>
  `flex items-center justify-center rounded-full font-medium transition ${
    compact ? COMPACT_CHIP : "min-h-11 flex-1 gap-1.5 px-2 text-xs"
  } ${active ? "bg-amber-500/20 text-amber-900 hover:bg-amber-500/30" : "bg-track text-ink-soft hover:bg-track-strong"}`;

function ModeRow({ p, compact = false, label, labelledBy }: { p: Purifier; compact?: boolean; label?: string; labelledBy?: string }) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} aria-label={label} className={`flex gap-0.5 rounded-full bg-track ${compact ? "p-0.5" : "p-1"}`}>
      {p.modes.map((m) => {
        const selected = p.mode?.percentage === m.percentage;
        return (
          <button
            key={m.percentage}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!p.on}
            onClick={() => p.setMode(m.percentage)}
            className={`min-w-0 rounded-full font-medium transition disabled:opacity-40 ${compact ? COMPACT_MODE : "min-h-10 flex-1 text-xs"} ${
              selected ? "bg-white font-semibold text-ink shadow-xs" : "text-ink-soft hover:text-ink"
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

/** Timer, lampu UV, dan kunci anak. Hanya yang tersedia dari alatnya yang tampil. */
function ExtraControls({ p, name, compact = false }: { p: Purifier; name: string; compact?: boolean }) {
  if (!p.timer && !p.uv && !p.childLock) return null;
  const timerActive = Boolean(p.timer && timerLabel(p.timer.state) !== "Mati");
  return (
    <div className={`flex ${compact ? "gap-1.5" : "gap-2"}`}>
      {p.timer && p.timerOptions.length > 0 && (
        <label className={`${chipCls(timerActive, compact)} ${p.on ? "" : "opacity-40"}`}>
          <Timer className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">Timer {name}</span>
          <select
            value={p.timer.state}
            disabled={!p.on}
            onChange={(e) => p.setTimer(e.target.value)}
            className="min-w-0 cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed"
          >
            {p.timerOptions.map((o) => (
              <option key={o} value={o} className="bg-[#fbf8f2] text-[#1f2433]">
                {timerLabel(o) === "Mati" ? "Timer mati" : `Timer ${timerLabel(o)}`}
              </option>
            ))}
          </select>
        </label>
      )}
      {p.uv && (
        <button
          type="button"
          aria-pressed={p.uv.state === "on"}
          disabled={!p.on}
          onClick={p.toggleUv}
          className={`${chipCls(p.uv.state === "on", compact)} disabled:opacity-40`}
        >
          <Sparkles className="size-3.5 shrink-0" aria-hidden />
          UV
        </button>
      )}
      {/* Tetap aktif saat purifier mati, supaya kunci selalu bisa dibuka. */}
      {p.childLock && (
        <button
          type="button"
          aria-pressed={p.childLock.state === "on"}
          disabled={!p.online}
          onClick={p.toggleChildLock}
          className={`${chipCls(p.childLock.state === "on", compact)} disabled:opacity-40`}
        >
          <Lock className="size-3.5 shrink-0" aria-hidden />
          Kunci anak
        </button>
      )}
    </div>
  );
}

export function PurifierCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const p = usePurifier(device, hass);
  const { filterPct } = p;

  return (
    <Glass className="flex flex-col gap-4 rounded-[22px] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`grid size-11 shrink-0 place-items-center rounded-full ${p.on ? "bg-emerald-600/15 text-emerald-700" : "bg-track text-ink-soft"}`}
          >
            <Wind className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">{device.name}</h3>
            <p className="truncate text-xs text-ink-muted">
              {p.mode ? `Menyala · ${p.mode.label}` : p.shortStatus}
              {device.area?.trim() ? ` · ${device.area.trim()}` : ""}
            </p>
          </div>
        </div>
        <Toggle on={p.on} disabled={!p.online} onChange={p.togglePower} label={p.on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`} />
      </div>

      {(p.meta.airQualityEntity || p.meta.filterEntity) && (
        <div className="flex gap-2.5">
          {p.meta.airQualityEntity && (
            <div className="min-w-0 flex-1 rounded-2xl bg-chip-soft px-3 py-2.5">
              <p className="text-xs text-ink-muted">Udara ruangan</p>
              <p className={`mt-1 flex items-center gap-2 text-2xl font-semibold leading-none ${p.air?.text ?? "text-ink-muted"}`}>
                {p.air && <span className={`size-2.5 shrink-0 rounded-full ${p.air.dot}`} aria-hidden />}
                {p.air?.label ?? "-"}
              </p>
            </div>
          )}
          {p.meta.filterEntity && (
            <div className="min-w-0 flex-1 rounded-2xl bg-chip-soft px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Filter className="size-3.5" aria-hidden />
                Filter
              </p>
              <p
                className={`mt-1 text-2xl font-semibold leading-none tabular-nums ${
                  !Number.isFinite(filterPct) ? "text-ink-muted" : filterPct <= FILTER_LOW_PCT ? "text-red-700" : "text-ink"
                }`}
              >
                {Number.isFinite(filterPct) ? `${Math.round(filterPct)}%` : "-"}
              </p>
            </div>
          )}
        </div>
      )}

      <div>
        <p id={`mode-${device.id}`} className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
          <Fan className="size-3.5" aria-hidden />
          Mode kipas
        </p>
        <ModeRow p={p} labelledBy={`mode-${device.id}`} />
      </div>

      <ExtraControls p={p} name={device.name} />
    </Glass>
  );
}

/** Kartu Purifier di Beranda: semua kondisi dan kontrol langsung terlihat, tanpa perlu dibuka. */
export function PurifierHomeCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const p = usePurifier(device, hass);
  const filterKnown = Number.isFinite(p.filterPct);
  const filterTone = !filterKnown ? "text-ink-muted" : p.filterPct <= FILTER_LOW_PCT ? "text-red-700" : "text-ink";

  return (
    <Glass className="@container flex flex-col justify-between gap-2.5 rounded-[22px] p-4 fit:min-h-0 fit:gap-1.5 fit:p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-ink">{device.name}</h2>
          <p className="truncate text-[11px] leading-tight text-ink-muted">
            {!p.online ? (
              p.shortStatus
            ) : (
              <>
                {p.meta.airQualityEntity && (
                  <>
                    Udara <strong className={`font-semibold ${p.air?.text ?? ""}`}>{p.air?.label ?? "-"}</strong>
                  </>
                )}
                {p.meta.airQualityEntity && p.meta.filterEntity && " · "}
                {p.meta.filterEntity && (
                  <>
                    Filter{" "}
                    <strong className={`font-semibold tabular-nums ${filterTone}`}>
                      {filterKnown ? `${Math.round(p.filterPct)}%` : "-"}
                    </strong>
                  </>
                )}
                {!p.meta.airQualityEntity && !p.meta.filterEntity && p.shortStatus}
              </>
            )}
          </p>
        </div>
        <Toggle on={p.on} disabled={!p.online} onChange={p.togglePower} label={p.on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`} />
      </div>
      <ModeRow p={p} compact label={`Mode kipas ${device.name}`} />
      <ExtraControls p={p} name={device.name} compact />
    </Glass>
  );
}
