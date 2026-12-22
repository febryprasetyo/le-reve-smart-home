"use client";

/* eslint-disable @next/next/no-img-element -- snapshot dan stream MJPEG kamera berubah kontinu, next/image tidak cocok */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Clock, Fan, Lightbulb, Maximize, Minus, Plus, Radio, RotateCw, Wind } from "lucide-react";
import type { CameraSource, CameraStreamMode, DeviceItem } from "@/lib/config-schema";
import { useConfig } from "@/hooks/ConfigProvider";
import { fmtTime, useNow } from "@/lib/format";
import type { Hass } from "@/hooks/useHass";
import { CardTitle, Glass, Toggle, Unavailable } from "./ui";

type ParsedCameraMeta = {
  source: CameraSource;
  frigateCamera: string;
  defaultMode: CameraStreamMode;
  showOnHome: boolean;
};

function parseCameraMeta(meta: Record<string, unknown>, fallbackMode: CameraStreamMode): ParsedCameraMeta {
  const source: CameraSource = meta.source === "ha" || meta.source === "frigate" ? meta.source : "auto";
  const frigateCamera = typeof meta.frigateCamera === "string" ? meta.frigateCamera.trim() : "";
  const defaultMode: CameraStreamMode = meta.defaultMode === "mjpeg" || meta.defaultMode === "snapshot" ? meta.defaultMode : fallbackMode;
  const showOnHome = meta.showOnHome !== false;
  return { source, frigateCamera, defaultMode, showOnHome };
}

function cameraUrl(cam: DeviceItem, mode: CameraStreamMode, source: CameraSource, tick?: number): string {
  const params = new URLSearchParams({ mode, source });
  if (mode === "snapshot" && tick !== undefined) params.set("t", String(tick));
  return `/api/camera/${encodeURIComponent(cam.entityId)}?${params.toString()}`;
}

/* ---------------- CCTV ---------------- */

export function CameraCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const homeCameras = useMemo(() => {
    const enabled = (config?.devices ?? []).filter((d) => d.kind === "camera" && d.enabled);
    const pinned = enabled.filter((d) => d.meta.showOnHome !== false);
    return pinned.length > 0 ? pinned : enabled;
  }, [config?.devices]);

  const [selectedId, setSelectedId] = useState<string>("");
  const [modeOverrides, setModeOverrides] = useState<Record<string, CameraStreamMode>>({});
  const [tick, setTick] = useState(0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const now = useNow();

  const cam = homeCameras.find((c) => c.id === selectedId) ?? homeCameras[0] ?? null;
  const fallbackMode: CameraStreamMode = config?.frigateDefaultMode === "mjpeg" ? "mjpeg" : "snapshot";
  const meta = cam ? parseCameraMeta(cam.meta, fallbackMode) : null;
  const streamMode: CameraStreamMode = cam ? (modeOverrides[cam.id] ?? meta?.defaultMode ?? "snapshot") : "snapshot";
  const demo = hass.mode === "demo";

  const feedKey = cam ? `${cam.id}:${streamMode}:${tick > 0 ? "r" : "0"}` : "";
  const failed = Boolean(cam && failedKey === `${cam.id}:${streamMode}`);

  useEffect(() => {
    if (demo || !cam || streamMode === "mjpeg") return;
    const t = setInterval(() => setTick((x) => x + 1), 2000);
    return () => clearInterval(t);
  }, [demo, cam, streamMode]);

  if (!cam || !meta) {
    return (
      <Glass className="flex flex-col">
        <CardTitle>CCTV</CardTitle>
        <div className="flex min-h-56 flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-stone-900/15 p-6 text-center fit:min-h-0">
          <Camera className="size-8 text-ink-muted" aria-hidden />
          <p className="mt-2.5 text-sm font-medium text-ink">Belum ada kamera dikonfigurasi</p>
          <p className="mt-1 text-xs text-ink-muted">Tambahkan kamera Home Assistant atau Frigate di menu Pengaturan.</p>
          <Link
            href="/pengaturan"
            className="mt-4 inline-flex min-h-11 items-center rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-600"
          >
            Atur di Pengaturan
          </Link>
        </div>
      </Glass>
    );
  }

  const src = demo ? "/demo-carport.png" : cameraUrl(cam, streamMode, meta.source, streamMode === "snapshot" ? tick : undefined);
  const usingFrigate =
    Boolean(config?.frigateConfigured) &&
    (meta.source === "frigate" || (meta.source === "auto" && meta.frigateCamera.length > 0));

  const toggleStreamMode = () => {
    const next: CameraStreamMode = streamMode === "mjpeg" ? "snapshot" : "mjpeg";
    setFailedKey(null);
    setModeOverrides((prev) => ({ ...prev, [cam.id]: next }));
    setTick((x) => x + 1);
  };

  return (
    <Glass className="flex flex-col">
      <CardTitle
        right={
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {homeCameras.length > 1 && (
              <div role="tablist" aria-label="Pilih kamera" className="flex max-w-48 items-center gap-1 overflow-x-auto rounded-full bg-track p-0.5 no-scrollbar">
                {homeCameras.map((c) => {
                  const active = c.id === cam.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedId(c.id);
                        setFailedKey(null);
                      }}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        active ? "bg-white text-ink shadow-xs" : "text-ink-soft hover:text-ink"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}

            {!demo && (
              <button
                type="button"
                onClick={toggleStreamMode}
                aria-label={streamMode === "mjpeg" ? "Ganti ke mode Snapshot" : "Ganti ke mode Live MJPEG"}
                title={streamMode === "mjpeg" ? "Sedang streaming MJPEG kontinu" : "Snapshot diperbarui tiap 2 detik"}
                className={`flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                  streamMode === "mjpeg"
                    ? "bg-emerald-600/15 text-emerald-800 hover:bg-emerald-600/25"
                    : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
                }`}
              >
                {streamMode === "mjpeg" ? (
                  <>
                    <Radio className="size-3.5" aria-hidden />
                    Live
                  </>
                ) : (
                  <>
                    <Camera className="size-3.5" aria-hidden />
                    Snapshot
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              aria-label="Layar penuh"
              onClick={() => boxRef.current?.requestFullscreen()}
              className="grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-track hover:text-ink"
            >
              <Maximize className="size-4" aria-hidden />
            </button>
          </div>
        }
      >
        CCTV
      </CardTitle>

      <div ref={boxRef} className="relative min-h-56 flex-1 overflow-hidden rounded-2xl bg-stone-900/15 fit:min-h-0">
        {failed && !demo ? (
          <div className="flex size-full min-h-56 flex-col items-center justify-center bg-stone-900/80 p-6 text-center text-on-media">
            <Camera className="size-8 opacity-80" aria-hidden />
            <p className="mt-2 text-sm font-medium">Kamera {cam.name} tidak tersedia</p>
            <p className="mt-1 text-xs opacity-75">Periksa koneksi Home Assistant atau Frigate.</p>
            <button
              type="button"
              onClick={() => {
                setFailedKey(null);
                setTick((x) => x + 1);
              }}
              className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-xs font-medium text-on-media transition hover:bg-white/25"
            >
              <RotateCw className="size-3.5" aria-hidden />
              Coba Lagi
            </button>
          </div>
        ) : (
          <img
            key={streamMode === "mjpeg" ? feedKey : cam.id}
            src={src}
            alt={`Kamera ${cam.name}`}
            onError={() => {
              if (!demo) setFailedKey(`${cam.id}:${streamMode}`);
            }}
            className="absolute inset-0 size-full object-cover"
          />
        )}

        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10 text-xs text-on-media sm:text-sm">
          <span className="flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5">
            <span className={`size-2 rounded-full ${failed ? "bg-red-500" : "bg-emerald-400"}`} aria-hidden />
            {failed ? "Offline" : cam.name}
          </span>
          {!demo && (
            <span className="rounded-full bg-black/55 px-2.5 py-1.5 text-[11px] font-medium">
              {usingFrigate ? "Frigate" : "HA"}
            </span>
          )}
          <span className="ml-auto flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 tabular-nums">
            <Clock className="size-3.5" aria-hidden />
            {now ? fmtTime(now, true) : "--:--:--"}
          </span>
          <a
            href={demo ? "/demo-carport.png" : cameraUrl(cam, "snapshot", meta.source)}
            download={`snapshot-${cam.name.toLowerCase().replace(/\s+/g, "-")}.jpg`}
            className="flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 transition hover:bg-black/75"
          >
            <Camera className="size-3.5" aria-hidden />
            Unduh
          </a>
        </div>
      </div>
    </Glass>
  );
}

/* ---------------- AC ---------------- */

const FAN_LABEL: Record<string, string> = { low: "Low", medium: "Medium", high: "High", auto: "Auto" };
const MODE_LABEL: Record<string, string> = { cool: "Cooling", dry: "Dry", fan_only: "Fan", auto: "Auto", heat: "Heating", off: "Mati" };
const DIAL_TICKS = 45;

export function AcCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const acDevices = useMemo(
    () => (config?.devices ?? []).filter((d) => d.kind === "ac" && d.enabled),
    [config?.devices],
  );
  const [selectedId, setSelectedId] = useState<string>("");
  const selectedAc = acDevices.find((d) => d.id === selectedId) ?? acDevices[0] ?? null;

  if (!selectedAc) {
    return (
      <Glass className="flex flex-col justify-between p-6">
        <CardTitle>AC</CardTitle>
        <div className="my-auto flex flex-col items-center rounded-2xl border border-dashed border-stone-900/15 p-5 text-center">
          <Wind className="size-7 text-ink-muted" aria-hidden />
          <p className="mt-2 text-sm font-medium text-ink">Belum ada AC dikonfigurasi</p>
          <p className="mt-1 text-xs text-ink-muted">Tambahkan unit AC di menu Pengaturan.</p>
          <Link
            href="/pengaturan"
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-600"
          >
            Atur di Pengaturan
          </Link>
        </div>
      </Glass>
    );
  }

  const ac = hass.states[selectedAc.entityId];
  if (!ac) {
    return (
      <Glass className="flex flex-col p-6">
        <CardTitle>{selectedAc.name}</CardTitle>
        <Unavailable text={hass.mode === "unconfigured" ? "Hubungkan Home Assistant di Pengaturan" : "AC belum terhubung"} />
      </Glass>
    );
  }

  const a = ac.attributes as {
    temperature?: number;
    fan_mode?: string;
    fan_modes?: string[];
    min_temp?: number;
    max_temp?: number;
  };
  const fanOptions = ["low", "medium", "high"].filter((m) => !a.fan_modes || a.fan_modes.includes(m));
  const on = ac.state !== "off" && ac.state !== "unavailable";
  const min = a.min_temp ?? 16;
  const max = a.max_temp ?? 30;
  const target = a.temperature ?? 24;
  const frac = Math.min(1, Math.max(0, (target - min) / Math.max(1, max - min)));

  // Busur 260 derajat: dari kiri-bawah (140) searah jarum jam ke kanan-bawah (40)
  const cx = 130;
  const cy = 122;
  const R = 104;
  const C = 2 * Math.PI * R;
  const arcLen = C * (260 / 360);
  const knobRad = ((140 + frac * 260) * Math.PI) / 180;
  const knob = { x: cx + R * Math.cos(knobRad), y: cy + R * Math.sin(knobRad) };

  const setTemp = (t: number) => {
    const v = Math.min(max, Math.max(min, t));
    void hass.callService("climate", "set_temperature", { entity_id: selectedAc.entityId, temperature: v }, { attributes: { temperature: v } });
  };
  const togglePower = () => {
    const mode = on ? "off" : "cool";
    void hass.callService("climate", "set_hvac_mode", { entity_id: selectedAc.entityId, hvac_mode: mode }, { state: mode });
  };

  return (
    <Glass className="flex flex-col justify-between p-6">
      <header className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-semibold leading-tight tracking-[-0.015em] text-ink">{selectedAc.name}</h2>
            <p className="mt-0.5 text-xs text-ink-muted">{selectedAc.area?.trim() || "Suhu Ruangan"}</p>
          </div>
          <Toggle on={on} onChange={togglePower} label={on ? `Matikan ${selectedAc.name}` : `Nyalakan ${selectedAc.name}`} />
        </div>

        {acDevices.length > 1 && (
          <div role="tablist" aria-label="Pilih unit AC" className="flex gap-1 overflow-x-auto rounded-full bg-track p-1 no-scrollbar">
            {acDevices.map((d) => {
              const active = d.id === selectedAc.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedId(d.id)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                    active ? "bg-white text-ink shadow-xs" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {d.name}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <div className="relative mx-auto my-2 w-full max-w-[270px]">
        <svg viewBox="0 0 260 220" className="w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="acHoneyArc" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#d9b878" />
              <stop offset="100%" stopColor="#b08a4a" />
            </linearGradient>
          </defs>

          {/* Garis skala radial di sisi dalam busur */}
          {Array.from({ length: DIAL_TICKS }, (_, i) => {
            const tFrac = i / (DIAL_TICKS - 1);
            const rad = ((140 + tFrac * 260) * Math.PI) / 180;
            const activeTick = on && tFrac <= frac;
            return (
              <line
                key={i}
                x1={cx + 86 * Math.cos(rad)}
                y1={cy + 86 * Math.sin(rad)}
                x2={cx + 94 * Math.cos(rad)}
                y2={cy + 94 * Math.sin(rad)}
                stroke={activeTick ? "#b08a4a" : "rgba(120,102,82,0.28)"}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            );
          })}

          {/* Track dasar */}
          <circle
            cx={cx}
            cy={cy}
            r={R}
            fill="none"
            stroke="rgba(120,102,82,0.20)"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${C}`}
            transform={`rotate(140 ${cx} ${cy})`}
          />

          {/* Busur aktif madu */}
          <circle
            cx={cx}
            cy={cy}
            r={R}
            fill="none"
            stroke={on ? "url(#acHoneyArc)" : "rgba(120,102,82,0.35)"}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={`${arcLen * frac} ${C}`}
            transform={`rotate(140 ${cx} ${cy})`}
            className="transition-all duration-500"
          />

          {/* Titik indikator di ujung busur */}
          <circle
            cx={knob.x}
            cy={knob.y}
            r="6.5"
            fill={on ? "#ffffff" : "#d6d3d1"}
            stroke={on ? "#b08a4a" : "#78716c"}
            strokeWidth="2.5"
          />
        </svg>

        {/* Hanya menampilkan 1 suhu utama di tengah dial */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6 text-center">
          <p className="flex items-start font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
            <span className="text-[56px] sm:text-[62px]">{target}</span>
            <span className="ml-0.5 mt-1 text-[26px] font-normal leading-none text-ink-soft">°C</span>
          </p>
          <p className="mt-2 text-sm font-medium leading-tight text-ink-soft">
            {MODE_LABEL[ac.state] ?? ac.state}
          </p>
          {on && a.fan_mode && (
            <p className="mt-0.5 text-xs font-medium leading-tight text-ink-muted">
              Kipas {FAN_LABEL[a.fan_mode] ?? a.fan_mode}
            </p>
          )}
        </div>

        {/* Batas min/max dan tombol - / + di bukaan bawah dial */}
        <div className="-mt-8 flex items-center justify-between px-4">
          <span className="text-sm tabular-nums text-ink-muted">{min}°</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              aria-label="Turunkan suhu"
              disabled={!on || target <= min}
              onClick={() => setTemp(target - 1)}
              className="grid size-12 place-items-center rounded-full border border-stone-900/12 bg-white text-ink shadow-xs transition hover:bg-amber-50 disabled:opacity-40"
            >
              <Minus className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Naikkan suhu"
              disabled={!on || target >= max}
              onClick={() => setTemp(target + 1)}
              className="grid size-12 place-items-center rounded-full border border-stone-900/12 bg-white text-ink shadow-xs transition hover:bg-amber-50 disabled:opacity-40"
            >
              <Plus className="size-5" aria-hidden />
            </button>
          </div>
          <span className="text-sm tabular-nums text-ink-muted">{max}°</span>
        </div>
      </div>

      {/* Pengaturan kecepatan kipas */}
      {fanOptions.length > 0 && (
        <div className="mt-4">
          <p id="fan-label" className="mb-2 flex items-center justify-center gap-1.5 text-xs font-medium text-ink-muted">
            <Fan className="size-3.5" aria-hidden />
            Kecepatan Kipas
          </p>
          <div
            role="radiogroup"
            aria-labelledby="fan-label"
            className="grid grid-cols-3 gap-1 rounded-full border border-stone-900/10 bg-track p-1"
          >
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
                    void hass.callService("climate", "set_fan_mode", { entity_id: selectedAc.entityId, fan_mode: m }, { attributes: { fan_mode: m } })
                  }
                  className={`min-h-10 rounded-full py-2 text-sm font-medium transition disabled:opacity-40 ${
                    selected ? "bg-white font-semibold text-ink shadow-xs" : "text-ink-soft hover:bg-white/60 hover:text-ink"
                  }`}
                >
                  {FAN_LABEL[m]}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Glass>
  );
}

/* ---------------- Lampu (Liquid Glass #2) ---------------- */

export function LightsCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const lights = useMemo(
    () => (config?.devices ?? []).filter((d) => d.kind === "light" && d.enabled),
    [config?.devices],
  );
  const visibleLights = lights.slice(0, 3);
  const extraCount = Math.max(0, lights.length - 3);
  const totalLights = lights.length;
  const onCount = lights.filter((l) => hass.states[l.entityId]?.state === "on").length;

  const setAllLights = (turnOn: boolean) => {
    for (const l of lights) {
      const s = hass.states[l.entityId];
      const rawBrightness = (s?.attributes as { brightness?: number } | undefined)?.brightness;
      if (turnOn) {
        const targetPct = rawBrightness && rawBrightness > 0 ? Math.round((rawBrightness / 255) * 100) : 80;
        void hass.callService(
          "light",
          "turn_on",
          { entity_id: l.entityId, brightness_pct: targetPct },
          { state: "on", attributes: { brightness: Math.round((targetPct / 100) * 255) } },
        );
      } else {
        void hass.callService("light", "turn_off", { entity_id: l.entityId }, { state: "off", attributes: { brightness: 0 } });
      }
    }
  };

  if (totalLights === 0) {
    return (
      <Glass className="liquid-glass lights-highlight flex flex-col justify-between p-5 sm:p-6">
        <CardTitle>Lampu</CardTitle>
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-stone-900/15 p-6 text-center">
          <Lightbulb className="size-7 text-ink-muted" aria-hidden />
          <p className="mt-2 text-sm font-medium text-ink">Belum ada lampu dikonfigurasi</p>
          <p className="mt-1 text-xs text-ink-muted">Tambahkan lampu rumah Anda di menu Pengaturan.</p>
          <Link
            href="/pengaturan"
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-600"
          >
            Atur di Pengaturan
          </Link>
        </div>
      </Glass>
    );
  }

  const gridCols = visibleLights.length === 1 ? "sm:grid-cols-1" : visibleLights.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3";

  return (
    <Glass className="liquid-glass lights-highlight flex flex-col justify-between p-5 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-ink">Lampu</h2>
          {extraCount > 0 && (
            <Link
              href="/perangkat"
              className="rounded-full bg-track px-2.5 py-1 text-xs font-medium text-ink-soft transition hover:bg-track-strong hover:text-ink"
            >
              +{extraCount} lainnya
            </Link>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Nyalakan semua lampu"
            disabled={onCount === totalLights}
            onClick={() => setAllLights(true)}
            className="min-h-9 rounded-full border border-amber-600/30 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-500/25 disabled:opacity-40"
          >
            Semua ON
          </button>
          <button
            type="button"
            aria-label="Matikan semua lampu"
            disabled={onCount === 0}
            onClick={() => setAllLights(false)}
            className="min-h-9 rounded-full border border-stone-900/12 bg-white/75 px-3 py-1.5 text-xs font-medium text-ink-soft transition hover:bg-white disabled:opacity-40"
          >
            Semua OFF
          </button>
        </div>
      </header>

      <ul className={`grid flex-1 grid-cols-1 gap-3 ${gridCols}`}>
        {visibleLights.map((l) => {
          const s = hass.states[l.entityId];
          const on = s?.state === "on";
          const rawBrightness = (s?.attributes as { brightness?: number } | undefined)?.brightness;
          const pct = on ? Math.max(1, Math.round(((rawBrightness ?? 255) / 255) * 100)) : 0;

          const setBrightness = (val: number) => {
            if (val <= 0) {
              void hass.callService("light", "turn_off", { entity_id: l.entityId }, { state: "off", attributes: { brightness: 0 } });
              return;
            }
            void hass.callService(
              "light",
              "turn_on",
              { entity_id: l.entityId, brightness_pct: val },
              { state: "on", attributes: { brightness: Math.round((val / 100) * 255) } },
            );
          };

          const handleToggle = () => {
            if (on) {
              void hass.callService("light", "turn_off", { entity_id: l.entityId }, { state: "off", attributes: { brightness: 0 } });
            } else {
              const targetPct = rawBrightness && rawBrightness > 0 ? Math.round((rawBrightness / 255) * 100) : 80;
              void hass.callService(
                "light",
                "turn_on",
                { entity_id: l.entityId, brightness_pct: targetPct },
                { state: "on", attributes: { brightness: Math.round((targetPct / 100) * 255) } },
              );
            }
          };

          return (
            <li
              key={l.id}
              className={`flex flex-col justify-between gap-3.5 rounded-2xl p-4 transition-all duration-200 ${
                on
                  ? "border border-amber-500/40 bg-gradient-to-b from-amber-100/80 to-amber-50/55 shadow-xs"
                  : "border border-stone-900/10 bg-white/65 hover:bg-white/85"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label={on ? `Matikan ${l.name}` : `Nyalakan ${l.name}`}
                  onClick={handleToggle}
                  className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-200 ${
                    on
                      ? "bg-amber-400 text-[#1f2433] shadow-sm"
                      : "border border-stone-900/12 bg-track text-ink-soft hover:bg-track-strong"
                  }`}
                >
                  <Lightbulb className="size-5" aria-hidden />
                </button>
                <Toggle on={on} label={l.name} onChange={handleToggle} />
              </div>

              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold leading-tight text-ink">
                  {l.name}
                  {!s && <span className="ml-1.5 text-xs font-normal text-ink-muted">tidak ditemukan</span>}
                </p>
                <div className="mt-1 flex items-center justify-between text-xs">
                  <span className={on ? "font-medium text-amber-800" : "text-ink-muted"}>
                    {on ? "Menyala" : "Mati"}
                  </span>
                  <span className="font-semibold tabular-nums text-ink-soft">{pct}%</span>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={100}
                value={pct}
                aria-label={`Kecerahan ${l.name}`}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="light-slider w-full"
                style={{
                  background: `linear-gradient(to right, #b08a4a ${pct}%, rgba(120,102,82,0.22) ${pct}%)`,
                }}
              />
            </li>
          );
        })}
      </ul>
    </Glass>
  );
}
