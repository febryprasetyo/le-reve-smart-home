"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useConfig } from "@/hooks/ConfigProvider";
import { useCctvStatus } from "@/hooks/useCctvStatus";
import { useHassContext } from "@/hooks/HassProvider";
import type { CctvStatus } from "@/lib/cctv/types";
import { fmtAgo, fmtTime, useNow } from "@/lib/format";
import { ActivityCard } from "../BottomCards";
import { CctvTabs, panelId, tabId, TABS, type TabKey } from "../cctv/CctvTabs";
import { ExploreTab } from "../cctv/ExploreTab";
import { ExportTab } from "../cctv/ExportTab";
import { LiveTab } from "../cctv/LiveTab";
import { PlaybackTab } from "../cctv/PlaybackTab";
import { ReviewTab } from "../cctv/ReviewTab";
import { SettingsTab } from "../cctv/SettingsTab";
import { SystemTab } from "../cctv/SystemTab";
import { PageTitle } from "../Shell";
import { CardTitle, Dot, Glass } from "../ui";

const FRIGATE_ONLY: TabKey[] = ["review", "explore", "playback", "export", "system"];

function DetectionCards() {
  const { config } = useConfig();
  const hass = useHassContext();
  const now = useNow(30_000);
  const camera = config?.devices.find((d) => d.kind === "camera" && d.enabled);

  const personSlot = config?.slots.person;
  const person = personSlot?.entityId ? hass.states[personSlot.entityId] : undefined;
  const detecting = person?.state === "on";
  const area =
    (typeof personSlot?.meta.area === "string" && personSlot.meta.area.trim()) ||
    personSlot?.label?.trim() ||
    camera?.area?.trim() ||
    camera?.name ||
    config?.location.rainAlertArea?.trim() ||
    "Area luar";

  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <div className="grid xl:col-span-4">
        <Glass>
          <CardTitle>Status Deteksi</CardTitle>
          {person ? (
            <div className="space-y-3">
              <p className="flex items-center gap-3">
                <Dot ok={!detecting} />
                <span className={`text-lg font-semibold ${detecting ? "text-red-700" : "text-ink"}`}>
                  {detecting ? `Ada orang di ${area}` : "Tidak ada orang terdeteksi"}
                </span>
              </p>
              <p className="text-sm text-ink-soft">
                Perubahan terakhir: {fmtTime(new Date(person.last_changed))}
                {now && ` (${fmtAgo(person.last_changed, now)})`}
              </p>
              <p className="truncate text-sm text-ink-muted">Sumber: {personSlot?.entityId}</p>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">
              {personSlot?.entityId
                ? "Sensor deteksi belum terhubung ke Home Assistant."
                : "Sensor deteksi belum diatur di Pengaturan."}
            </p>
          )}
        </Glass>
      </div>
      <div className="grid xl:col-span-8">
        <ActivityCard hass={hass} />
      </div>
    </div>
  );
}

function StatusLine({ status }: { status: CctvStatus }) {
  const total = status.cameras.length;
  const online = status.cameras.filter((c) => c.online).length;
  const source =
    status.mode === "frigate"
      ? `Frigate ${status.version ?? ""} terhubung`
      : status.mode === "ha"
        ? "Lewat Home Assistant, Frigate tidak terhubung"
        : "Frigate dan Home Assistant belum terhubung";
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-stone-900/12 bg-chip px-5 py-3 text-sm font-medium text-ink">
      <span className="flex items-center gap-2">
        <Dot ok={status.mode === "frigate"} />
        {source}
      </span>
      {total > 0 && (
        <span className="flex items-center gap-2 tabular-nums">
          <Dot ok={online === total} />
          {online} dari {total} kamera online
        </span>
      )}
    </p>
  );
}

function RetryPanel({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <Glass className="py-14 text-center">
      <p role="status" className="text-sm text-ink-muted">
        {text}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 min-h-11 rounded-full bg-amber-500 px-5 text-sm font-semibold text-white transition hover:bg-amber-600"
      >
        Coba Lagi
      </button>
    </Glass>
  );
}

export function CctvPage() {
  const { config, loading, error: configError, refreshConfig } = useConfig();
  const configFailed = !config && !loading && configError !== null;
  const { status, error, refresh } = useCctvStatus();
  const tab = useSearchParams().get("tab");
  const active = TABS.find((t) => t.key === tab)?.key ?? "live";
  const disabled = status?.mode === "frigate" ? [] : FRIGATE_ONLY;

  return (
    <div className="solid-panels space-y-5">
      <PageTitle title="CCTV" subtitle="Pantau dan kelola kamera Frigate dari satu tempat" />
      {status && <StatusLine status={status} />}
      <CctvTabs active={active} disabled={disabled} />

      {TABS.map(({ key }) => (
        <div key={key} id={panelId(key)} role="tabpanel" aria-labelledby={tabId(key)} hidden={key !== active}>
          {key !== active ? null : configFailed ? (
            <RetryPanel text="Konfigurasi tidak dapat dimuat" onRetry={() => void refreshConfig()} />
          ) : !status ? (
            error ? (
              <RetryPanel text="Status CCTV tidak dapat dimuat" onRetry={refresh} />
            ) : (
              <p className="py-14 text-center text-sm text-ink-muted">Memuat kamera…</p>
            )
          ) : disabled.includes(key) ? (
            !config ? (
              <p className="py-14 text-center text-sm text-ink-muted">Memuat kamera…</p>
            ) : config.frigateConfigured ? (
              // Satu probe gagal tidak memindahkan pengguna dari tabnya.
              <RetryPanel text="Frigate terputus — mencoba lagi otomatis" onRetry={refresh} />
            ) : (
              <Glass className="py-14 text-center">
                <p className="text-sm text-ink-muted">Frigate belum diatur di Pengaturan</p>
                <Link
                  href="/pengaturan"
                  className="mt-4 inline-flex min-h-11 items-center rounded-full bg-amber-500 px-5 text-sm font-semibold text-white transition hover:bg-amber-600"
                >
                  Buka Pengaturan
                </Link>
              </Glass>
            )
          ) : key === "live" ? (
            <div className="space-y-5">
              <LiveTab status={status} />
              <DetectionCards />
            </div>
          ) : key === "review" ? (
            <ReviewTab status={status} />
          ) : key === "explore" ? (
            <ExploreTab status={status} />
          ) : key === "playback" ? (
            <PlaybackTab status={status} />
          ) : key === "export" ? (
            <ExportTab status={status} />
          ) : key === "settings" ? (
            <SettingsTab status={status} />
          ) : (
            <SystemTab status={status} />
          )}
        </div>
      ))}
    </div>
  );
}
