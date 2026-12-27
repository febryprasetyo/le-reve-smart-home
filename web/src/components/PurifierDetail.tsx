"use client";

import { useId, type ReactNode } from "react";
import { Fan, Filter, Lock, Sparkles, Timer, Wind, X } from "lucide-react";
import type { DeviceItem } from "@/lib/config-schema";
import type { Hass } from "@/hooks/useHass";
import { timerLabel } from "@/lib/purifier";
import { Modal } from "./cctv/ConfirmDialog";
import { FILTER_LOW_PCT, usePurifier } from "./PurifierCard";
import { Toggle } from "./ui";

type Option = { key: string; label: string; selected: boolean; onSelect: () => void };

function OptionRow({ title, icon, options, disabled }: { title: string; icon: ReactNode; options: Option[]; disabled: boolean }) {
  const titleId = useId();
  return (
    <section>
      <h3 id={titleId} className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-ink">
        {icon}
        {title}
      </h3>
      <div role="radiogroup" aria-labelledby={titleId} className="flex gap-1.5">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={o.selected}
            disabled={disabled}
            onClick={o.onSelect}
            className={`min-h-12 min-w-0 flex-1 rounded-2xl px-1 text-[13px] font-medium transition disabled:opacity-40 sm:text-sm ${
              o.selected ? "bg-amber-500 font-semibold text-[#1f2433] shadow-xs" : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

function SwitchRow({
  icon,
  title,
  note,
  on,
  disabled,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  note: string;
  on: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 py-2">
      <span className="text-ink-soft">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="text-xs text-ink-muted">{note}</p>
      </div>
      <Toggle on={on} disabled={disabled} onChange={onChange} label={title} />
    </div>
  );
}

/** Kartu detail purifier: semua kondisi dan kontrol, dibuka dari Beranda maupun halaman Perangkat. */
export function PurifierDetail({ device, hass, onClose }: { device: DeviceItem; hass: Hass; onClose: () => void }) {
  const p = usePurifier(device, hass);
  const titleId = useId();
  const { filterPct } = p;
  const filterKnown = Number.isFinite(filterPct);
  const filterLow = filterKnown && filterPct <= FILTER_LOW_PCT;
  const area = device.area?.trim();

  return (
    <Modal labelledBy={titleId} onClose={onClose} className="max-w-lg">
      <div className="space-y-6 p-5 sm:p-7">
        <header className="flex items-center gap-3">
          <span
            className={`grid size-12 shrink-0 place-items-center rounded-full ${p.on ? "bg-emerald-600/15 text-emerald-700" : "bg-track text-ink-soft"}`}
          >
            <Wind className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-lg font-semibold leading-tight text-ink">
              {device.name}
            </h2>
            <p className="truncate text-sm text-ink-muted">
              {p.mode ? `Menyala · ${p.mode.label}` : p.shortStatus}
              {area ? ` · ${area}` : ""}
            </p>
          </div>
          <Toggle on={p.on} disabled={!p.online} onChange={p.togglePower} label={p.on ? `Matikan ${device.name}` : `Nyalakan ${device.name}`} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail"
            className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-track hover:text-ink"
          >
            <X className="size-5" aria-hidden />
          </button>
        </header>

        {(p.meta.airQualityEntity || p.meta.filterEntity) && (
          <div className="flex gap-3">
            {p.meta.airQualityEntity && (
              <div className="min-w-0 flex-1 rounded-2xl bg-track p-4">
                <p className="text-xs text-ink-muted">Udara ruangan</p>
                <p className={`mt-2 flex items-center gap-2 text-[32px] font-semibold leading-none ${p.air?.text ?? "text-ink-muted"}`}>
                  {p.air && <span className={`size-3 shrink-0 rounded-full ${p.air.dot}`} aria-hidden />}
                  {p.air?.label ?? "-"}
                </p>
              </div>
            )}
            {p.meta.filterEntity && (
              <div className="min-w-0 flex-1 rounded-2xl bg-track p-4">
                <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <Filter className="size-3.5" aria-hidden />
                  Filter
                </p>
                <p className={`mt-2 text-[32px] font-semibold leading-none tabular-nums ${!filterKnown ? "text-ink-muted" : filterLow ? "text-red-700" : "text-ink"}`}>
                  {filterKnown ? `${Math.round(filterPct)}%` : "-"}
                </p>
                {filterLow && <p className="mt-1.5 text-xs font-semibold text-red-700">Periksa filter</p>}
              </div>
            )}
          </div>
        )}

        <OptionRow
          title="Mode kipas"
          icon={<Fan className="size-4" aria-hidden />}
          disabled={!p.on}
          options={p.modes.map((m) => ({
            key: String(m.percentage),
            label: m.label,
            selected: p.mode?.percentage === m.percentage,
            onSelect: () => p.setMode(m.percentage),
          }))}
        />

        {p.timer && p.timerOptions.length > 0 && (
          <OptionRow
            title="Timer"
            icon={<Timer className="size-4" aria-hidden />}
            disabled={!p.on}
            options={p.timerOptions.map((o) => ({
              key: o,
              label: timerLabel(o),
              selected: p.timer?.state === o,
              onSelect: () => p.setTimer(o),
            }))}
          />
        )}

        {(p.uv || p.childLock) && (
          <div className="divide-y divide-stone-900/10 border-t border-stone-900/10">
            {p.uv && (
              <SwitchRow
                icon={<Sparkles className="size-5" aria-hidden />}
                title="Lampu UV"
                note={p.on ? "Sterilisasi UV di dalam alat" : "Nyalakan purifier untuk mengubahnya"}
                on={p.uv.state === "on"}
                disabled={!p.on}
                onChange={p.toggleUv}
              />
            )}
            {p.childLock && (
              <SwitchRow
                icon={<Lock className="size-5" aria-hidden />}
                title="Kunci anak"
                note="Mengunci tombol di alatnya"
                on={p.childLock.state === "on"}
                disabled={!p.online}
                onChange={p.toggleChildLock}
              />
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
