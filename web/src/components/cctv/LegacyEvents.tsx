"use client";

/* eslint-disable @next/next/no-img-element -- snapshot dan thumbnail event Frigate, next/image tidak cocok */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Film, RefreshCw, ShieldAlert, X } from "lucide-react";
import type { DeviceItem, FrigateEvent } from "@/lib/config-schema";
import { useConfig } from "@/hooks/ConfigProvider";
import { fmtAgo, fmtTime, useNow } from "@/lib/format";
import { Glass } from "../ui";

const EVENT_LABELS: { id: string; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "person", label: "Orang" },
  { id: "car", label: "Mobil" },
  { id: "motorcycle", label: "Motor" },
  { id: "package", label: "Paket" },
];

const LABEL_MAP: Record<string, string> = {
  person: "Orang",
  car: "Mobil",
  motorcycle: "Motor",
  package: "Paket",
};

function EventModal({
  event,
  onClose,
}: {
  event: FrigateEvent;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"snapshot" | "clip">("snapshot");
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const dt = new Date(event.startTime * 1000);
  const labelText = LABEL_MAP[event.label] ?? event.label;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="menu-panel flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px]">
        <header className="flex items-center justify-between gap-3 border-b border-stone-900/10 px-5 py-4">
          <div className="min-w-0">
            <h2 id="event-modal-title" className="truncate text-base font-semibold text-ink">
              {labelText} terdeteksi di {event.camera}
            </h2>
            <p className="text-xs tabular-nums text-ink-muted">
              {dt.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" })}
              {event.topScore !== null ? ` · Confidence ${Math.round(event.topScore * 100)}%` : ""}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label="Tutup pratinjau event"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-track text-ink transition hover:bg-track-strong"
          >
            <X className="size-5" aria-hidden />
          </button>
        </header>

        {event.hasClip && event.clipUrl && (
          <div role="tablist" aria-label="Mode pratinjau event" className="flex gap-2 border-b border-stone-900/10 px-5 py-3">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "snapshot"}
              onClick={() => setTab("snapshot")}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                tab === "snapshot" ? "bg-amber-500 text-white" : "bg-track text-ink-soft hover:text-ink"
              }`}
            >
              <Camera className="size-3.5" aria-hidden />
              Snapshot Berlabel
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "clip"}
              onClick={() => setTab("clip")}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${
                tab === "clip" ? "bg-amber-500 text-white" : "bg-track text-ink-soft hover:text-ink"
              }`}
            >
              <Film className="size-3.5" aria-hidden />
              Klip Video
            </button>
          </div>
        )}

        <div className="flex-1 overflow-auto bg-black/90">
          {tab === "clip" && event.hasClip && event.clipUrl ? (
            <video
              controls
              autoPlay
              playsInline
              preload="metadata"
              src={event.clipUrl}
              className="aspect-video w-full bg-black"
            />
          ) : (
            <img
              src={event.snapshotUrl}
              alt={`Snapshot deteksi ${labelText} di ${event.camera}`}
              className="aspect-video w-full object-contain"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function FrigateEventsSection({ cameras }: { cameras: DeviceItem[] }) {
  const now = useNow(30_000);
  const [cameraFilter, setCameraFilter] = useState("all");
  const [labelFilter, setLabelFilter] = useState("all");
  const [events, setEvents] = useState<FrigateEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeEvent, setActiveEvent] = useState<FrigateEvent | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const cameraOptions = useMemo(() => {
    const names = new Set<string>();
    for (const c of cameras) {
      const fc = typeof c.meta.frigateCamera === "string" ? c.meta.frigateCamera.trim() : "";
      if (fc) names.add(fc);
    }
    for (const e of events) names.add(e.camera);
    return Array.from(names).sort();
  }, [cameras, events]);

  const fetchEvents = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "24" });
      if (cameraFilter !== "all") params.set("camera", cameraFilter);
      if (labelFilter !== "all") params.set("label", labelFilter);
      const res = await fetch(`/api/frigate/events?${params.toString()}`, { cache: "no-store", signal });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Gagal memuat event (${res.status})`);
      }
      const data = (await res.json()) as { events?: FrigateEvent[] } | FrigateEvent[];
      const list = Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : [];
      if (!signal?.aborted) setEvents(list);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : "Event Frigate tidak dapat dimuat");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [cameraFilter, labelFilter]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchEvents(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchEvents]);

  const closeModal = useCallback(() => {
    setActiveEvent(null);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  return (
    <Glass className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-ink">Riwayat Event Deteksi Frigate</h2>
          <p className="text-xs text-ink-muted">Klik thumbnail untuk melihat snapshot berlabel atau klip rekaman.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            void fetchEvents();
          }}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-track px-4 py-2 text-xs font-semibold text-ink transition hover:bg-track-strong disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
          Muat Ulang
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Filter label deteksi" className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:pb-0">
          {EVENT_LABELS.map((item) => {
            const active = labelFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLabelFilter(item.id)}
                className={`min-h-10 shrink-0 rounded-full px-3.5 text-xs font-semibold transition ${
                  active ? "bg-amber-500 text-white" : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="shrink-0">
          <label htmlFor="frigate-cam-filter" className="sr-only">
            Filter kamera
          </label>
          <select
            id="frigate-cam-filter"
            value={cameraFilter}
            onChange={(e) => setCameraFilter(e.target.value)}
            className="min-h-10 w-full rounded-full border border-stone-900/12 bg-chip px-4 text-xs font-medium text-ink sm:w-auto"
          >
            <option value="all">Semua Kamera</option>
            {cameraOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && events.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="aspect-video animate-pulse rounded-2xl bg-track" />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-red-600/25 bg-red-50/70 p-4 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <button
            type="button"
            onClick={() => {
              void fetchEvents();
            }}
            className="mt-3 min-h-10 rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700"
          >
            Coba Lagi
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-900/15 py-10 text-center">
          <ShieldAlert className="mx-auto size-7 text-ink-muted" aria-hidden />
          <p className="mt-2 text-sm font-medium text-ink">Belum ada event deteksi untuk filter ini.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {events.map((ev) => {
            const labelText = LABEL_MAP[ev.label] ?? ev.label;
            const iso = new Date(ev.startTime * 1000).toISOString();
            return (
              <li key={ev.id}>
                <button
                  type="button"
                  onClick={(e) => {
                    triggerRef.current = e.currentTarget;
                    setActiveEvent(ev);
                  }}
                  className="group w-full overflow-hidden rounded-2xl border border-stone-900/10 bg-chip text-left transition hover:border-amber-500/50"
                >
                  <div className="relative aspect-video overflow-hidden bg-stone-900/20">
                    <img
                      src={ev.thumbnailUrl}
                      alt={`${labelText} di ${ev.camera}`}
                      loading="lazy"
                      className="size-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-black/75 to-transparent p-2.5 pt-8 text-[11px] font-medium text-on-media">
                      <span className="rounded-full bg-black/55 px-2.5 py-0.5">{labelText}</span>
                      {ev.hasClip && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5">
                          <Film className="size-3" aria-hidden />
                          Klip
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">{ev.camera}</p>
                      <p className="truncate text-[11px] tabular-nums text-ink-muted">
                        {now ? fmtAgo(iso, now) : fmtTime(new Date(iso))}
                      </p>
                    </div>
                    {ev.topScore !== null && (
                      <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-soft">
                        {Math.round(ev.topScore * 100)}%
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {activeEvent && <EventModal event={activeEvent} onClose={closeModal} />}
    </Glass>
  );
}

/** Riwayat event Frigate dari halaman lama; diganti tab Review baru. */
export function LegacyEvents() {
  const { config } = useConfig();
  const cameras = useMemo(
    () => (config?.devices ?? []).filter((d) => d.kind === "camera" && d.enabled),
    [config?.devices],
  );
  const frigateConfigured = Boolean(config?.frigateConfigured);
  const showFrigateEvents = frigateConfigured && Boolean(config?.modules.frigateEvents);

  return (
    <>
      {showFrigateEvents ? (
        <FrigateEventsSection cameras={cameras} />
      ) : !frigateConfigured ? (
        <Glass className="flex flex-col items-start justify-between gap-3 border-dashed border-stone-900/15 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-ink">Riwayat Event Frigate belum aktif</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Hubungkan server Frigate secara opsional di Pengaturan untuk melihat thumbnail deteksi dan memutar klip MP4 langsung dari dashboard.
            </p>
          </div>
          <Link
            href="/pengaturan"
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-track px-4 py-2 text-xs font-semibold text-ink transition hover:bg-track-strong"
          >
            Konfigurasi Frigate
          </Link>
        </Glass>
      ) : null}
    </>
  );
}
