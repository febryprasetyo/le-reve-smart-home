"use client";

import { useState } from "react";
import { ChevronRight, Fan, Filter, Lock, Sparkles, Timer, Wind } from "lucide-react";
import type { DeviceItem } from "@/lib/config-schema";
import type { HassEntity } from "@/lib/entities";
import type { Hass } from "@/hooks/useHass";
import { activeMode, airLevel, purifierModes, readPurifierMeta, timerLabel } from "@/lib/purifier";
import { PurifierDetail } from "./PurifierDetail";
import { Glass, Toggle } from "./ui";

export const FILTER_LOW_PCT = 10;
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

const chipCls = (active: boolean) =>
  `flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-medium transition ${
    active ? "bg-amber-500/20 text-amber-900 hover:bg-amber-500/30" : "bg-track text-ink-soft hover:bg-track-strong"
  }`;

export function PurifierCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const p = usePurifier(device, hass);
  const [detailOpen, setDetailOpen] = useState(false);
  const { filterPct, timerOptions } = p;
  const timerActive = Boolean(p.timer && timerLabel(p.timer.state) !== "Mati");

  return (
    <Glass className="flex flex-col gap-4 rounded-[22px] p-4">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`Buka detail ${device.name}`}
          onClick={() => setDetailOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left"
        >
          <span
            className={`grid size-11 shrink-0 place-items-center rounded-full ${p.on ? "bg-emerald-600/15 text-emerald-700" : "bg-track text-ink-soft"}`}
          >
            <Wind className="size-5" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1 text-sm font-semibold text-ink">
              <span className="truncate">{device.name}</span>
              <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
            </span>
            <span className="block truncate text-xs text-ink-muted">
              {p.mode ? `Menyala · ${p.mode.label}` : p.shortStatus}
              {device.area?.trim() ? ` · ${device.area.trim()}` : ""}
            </span>
          </span>
        </button>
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
        <div role="radiogroup" aria-labelledby={`mode-${device.id}`} className="flex gap-1 rounded-full bg-track p-1">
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
                className={`min-h-10 min-w-0 flex-1 rounded-full text-xs font-medium transition disabled:opacity-40 ${
                  selected ? "bg-white font-semibold text-ink shadow-xs" : "text-ink-soft hover:text-ink"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {(p.timer || p.uv || p.childLock) && (
        <div className="flex gap-2">
          {p.timer && timerOptions.length > 0 && (
            <label className={`${chipCls(timerActive)} ${p.on ? "" : "opacity-40"}`}>
              <Timer className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">Timer {device.name}</span>
              <select
                value={p.timer.state}
                disabled={!p.on}
                onChange={(e) => p.setTimer(e.target.value)}
                className="min-w-0 cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed"
              >
                {timerOptions.map((o) => (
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
              className={`${chipCls(p.uv.state === "on")} disabled:opacity-40`}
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
              className={`${chipCls(p.childLock.state === "on")} disabled:opacity-40`}
            >
              <Lock className="size-3.5 shrink-0" aria-hidden />
              Kunci anak
            </button>
          )}
        </div>
      )}
      {detailOpen && <PurifierDetail device={device} hass={hass} onClose={() => setDetailOpen(false)} />}
    </Glass>
  );
}

/** Kartu Purifier di Beranda, seukuran kartu Kelembapan. Kontrol lainnya ada di kartu detail. */
export function PurifierHomeCard({ device, hass }: { device: DeviceItem; hass: Hass }) {
  const p = usePurifier(device, hass);
  const [detailOpen, setDetailOpen] = useState(false);

  return (
    <Glass className="@container flex flex-col justify-between gap-2 rounded-[22px] p-4 fit:min-h-0 fit:p-3.5">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`Buka detail ${device.name}`}
          onClick={() => setDetailOpen(true)}
          className="min-w-0 flex-1 rounded-xl text-left"
        >
          <span className="flex items-center gap-0.5 text-[15px] font-semibold leading-tight text-ink">
            <span className="truncate">{device.name}</span>
            <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-ink-muted">{p.shortStatus}</span>
        </button>
        <Toggle on={p.on} disabled={!p.online} onChange={p.togglePower} label={p.on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`} />
      </div>

      {p.meta.airQualityEntity && (
        <p className="flex items-baseline gap-1.5">
          <span className={`text-[22px] font-semibold leading-none tracking-[-0.02em] ${p.air?.text ?? "text-ink-muted"}`}>
            {p.air?.label ?? "-"}
          </span>
          <span className="truncate text-[11px] text-ink-muted">udara ruangan</span>
        </p>
      )}

      {/* Kartu terlalu sempit di HP: mode dipilih lewat kartu detail. */}
      <div role="radiogroup" aria-label={`Mode kipas ${device.name}`} className="hidden gap-0.5 rounded-full bg-track p-0.5 @min-[11.5rem]:flex">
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
              className={`min-h-7 min-w-0 flex-auto rounded-full text-[10px] font-medium transition disabled:opacity-40 @min-[17rem]:min-h-9 @min-[17rem]:flex-1 @min-[17rem]:text-xs ${
                selected ? "bg-white font-semibold text-ink shadow-xs" : "text-ink-soft hover:text-ink"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>
      {detailOpen && <PurifierDetail device={device} hass={hass} onClose={() => setDetailOpen(false)} />}
    </Glass>
  );
}
