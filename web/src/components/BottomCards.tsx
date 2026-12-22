"use client";

/* eslint-disable @next/next/no-img-element -- snapshot dari proxy kamera */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, PersonStanding, Router } from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { fmtAgo, fmtSpeed, fmtTime, useNow } from "@/lib/format";
import type { Hass } from "@/hooks/useHass";
import { Dot, Glass, Unavailable } from "./ui";

export function ActivityCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const now = useNow(30_000);
  const personSlot = config?.slots.person;
  const p = personSlot?.entityId ? hass.states[personSlot.entityId] : undefined;
  const conf = (p?.attributes as { confidence?: number } | undefined)?.confidence;
  const demo = hass.mode === "demo";
  const [imgFailed, setImgFailed] = useState(false);

  const primaryCam = useMemo(() => {
    const cams = (config?.devices ?? []).filter((d) => d.kind === "camera" && d.enabled);
    return cams.find((d) => d.meta.showOnHome !== false) ?? cams[0] ?? null;
  }, [config?.devices]);

  const area =
    (typeof personSlot?.meta.area === "string" && personSlot.meta.area.trim()) ||
    personSlot?.label?.trim() ||
    primaryCam?.area?.trim() ||
    primaryCam?.name ||
    config?.location.rainAlertArea?.trim() ||
    "Area luar";

  const active = p?.state === "on";

  return (
    <Glass className="flex flex-col justify-between rounded-[22px] p-4">
      <header className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Aktivitas Terakhir</h2>
        {p && now && (
          active ? (
            <span className="shrink-0 rounded-full border border-red-600/30 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800">
              Sekarang
            </span>
          ) : (
            <span className="shrink-0 text-[11px] tabular-nums text-ink-muted">{fmtAgo(p.last_changed, now)}</span>
          )
        )}
      </header>
      {p && now ? (
        <div className="flex items-center gap-3">
          <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-900/10">
            {!imgFailed && (demo || primaryCam) && (
              <img
                src={demo ? "/demo-carport.png" : `/api/camera/${encodeURIComponent(primaryCam!.entityId)}?mode=snapshot`}
                alt={`Snapshot ${area}`}
                onError={() => setImgFailed(true)}
                className="size-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <PersonStanding className="size-3.5 shrink-0 text-sky-700" aria-hidden />
              <p className="truncate text-xs font-semibold text-ink">
                {active ? "Manusia aktif" : "Manusia terdeteksi"}
              </p>
            </div>
            <p className="mt-1 truncate text-[11px] tabular-nums text-ink-soft">
              {fmtTime(new Date(p.last_changed))} · {area}
            </p>
            <p className="mt-0.5 truncate text-[11px] tabular-nums text-ink-muted">
              {conf !== undefined ? `Confidence ${Math.round(conf * 100)}%` : "Deteksi Frigate"}
            </p>
          </div>
        </div>
      ) : (
        <Unavailable text={personSlot?.entityId ? "Sensor deteksi belum terhubung" : "Sensor deteksi belum diatur"} />
      )}
    </Glass>
  );
}

export function MikrotikCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const wifiId = config?.slots.wifi_devices?.entityId;
  const dlId = config?.slots.wan_download?.entityId;
  const ulId = config?.slots.wan_upload?.entityId;
  const pingId = config?.slots.mikrotik_ping?.entityId;

  const wifiCountRaw = wifiId ? Number(hass.states[wifiId]?.state) : Number.NaN;
  const wifiCount = Number.isFinite(wifiCountRaw) ? Math.round(wifiCountRaw) : null;
  const dl = fmtSpeed(dlId ? hass.states[dlId] : undefined);
  const ul = fmtSpeed(ulId ? hass.states[ulId] : undefined);
  const mikrotikEntity = pingId ? hass.states[pingId] : undefined;
  const online = mikrotikEntity ? mikrotikEntity.state === "on" : null;

  return (
    <Glass className="flex flex-col justify-between rounded-[22px] p-4">
      <header className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">MikroTik</h2>
        <span className="flex items-center gap-1.5 text-[11px] text-ink-muted">
          {online !== null && <Dot ok={online} />}
          <Router className="size-3.5 text-ink-muted" aria-hidden />
        </span>
      </header>

      <p className="flex items-baseline gap-1.5">
        <span className="text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink">
          {wifiCount ?? "-"}
        </span>
        <span className="text-xs text-ink-muted">perangkat aktif</span>
      </p>

      <div aria-label="Trafik internet MikroTik" className="mt-2.5 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-sky-700/15 bg-sky-500/10 px-2.5 py-1.5">
          <span className="flex items-center gap-1 text-[10px] font-medium text-sky-800">
            <ArrowDown className="size-3" aria-hidden />
            Down
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-ink">
            {dl ?? "-"}
          </span>
        </div>
        <div className="rounded-xl border border-emerald-700/15 bg-emerald-500/10 px-2.5 py-1.5">
          <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-800">
            <ArrowUp className="size-3" aria-hidden />
            Up
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold tabular-nums text-ink">
            {ul ?? "-"}
          </span>
        </div>
      </div>
    </Glass>
  );
}
