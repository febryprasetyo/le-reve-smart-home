"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RefreshCw, Scissors, SkipBack, SkipForward } from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { mapReview, type ReviewItem } from "@/lib/cctv/review";
import {
  adjacentEvent,
  dayRangeWib,
  mediaOffset,
  mergeSegments,
  motionLevels,
  parseRecordings,
  previousEventTarget,
  retentionDays,
  snapToRecording,
  vodUrl,
  wallTime,
  wibDate,
  wibTime,
  wibToEpoch,
  type Segment,
} from "@/lib/cctv/timeline";
import type { CctvStatus } from "@/lib/cctv/types";
import { useNow } from "@/lib/format";
import { Glass } from "../ui";
import { HlsVideo } from "./HlsVideo";
import { Timeline } from "./Timeline";

const RATES = [0.5, 1, 2, 4, 8];
const MOTION_BUCKETS = 288;
const MOTION_SCALE_SEC = 300;
const EXPORT_MAX_SEC = 3600;

const chip = (active: boolean) =>
  `min-h-11 shrink-0 rounded-full px-4 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
    active ? "bg-amber-500 text-white" : "bg-track text-ink-soft enabled:hover:bg-track-strong enabled:hover:text-ink"
  }`;
const field = "min-h-11 rounded-full border border-stone-900/12 bg-chip px-4 text-xs font-medium text-ink";
const errorText = "text-sm font-medium text-red-700 dark:text-red-400";

async function getJson(path: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(`/api/cctv/frigate/${path}`, { cache: "no-store", signal });
  if (!res.ok) throw new Error(`Gagal memuat rekaman (${res.status})`);
  return res.json();
}

type DayData = {
  key: number;
  segments: Segment[];
  events: ReviewItem[];
  motion: number[];
  error: string | null;
  partial: boolean;
};

/** Jam yang sedang diputar; segmennya dibekukan agar pemetaan cocok dengan playlist yang dimuat. */
type Playing = {
  hourStart: number;
  segments: Segment[];
  offset: number;
  seek: number;
  attempt: number;
  /** Jam ini masih direkam ketika playlist dimuat. */
  recording: boolean;
};

type DayViewProps = { camera: string; cameraLabel: string; date: string; withEvents: boolean };

function DayView({ camera, cameraLabel, date, withEvents }: DayViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const range = useMemo(() => dayRangeWib(date), [date]);
  const now = useNow(30_000);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<DayData | null>(null);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [position, setPosition] = useState(range.start);
  const [rate, setRate] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = `after=${range.start}&before=${range.end}`;
    const cam = encodeURIComponent(camera);
    let partial = false;
    // Penanda dan gerakan hanya pelengkap: gagalnya tidak menghalangi pemutaran.
    const optional = (path: string) =>
      getJson(path, signal).catch(() => {
        partial = true;
        return [];
      });
    Promise.all([
      getJson(`api/${cam}/recordings?${query}`, signal),
      withEvents ? optional(`api/review?cameras=${cam}&${query}`) : [],
      optional(`api/review/activity/motion?cameras=${cam}&${query}&scale=${MOTION_SCALE_SEC}`),
    ])
      .then(([recordings, review, motion]) => {
        if (signal.aborted) return;
        setData({
          key: reload,
          segments: parseRecordings(recordings),
          events: mapReview(review).filter((e) => e.camera === camera),
          motion: motionLevels(motion, range, MOTION_BUCKETS),
          error: null,
          partial,
        });
      })
      .catch((err: unknown) => {
        if (signal.aborted) return;
        const error = err instanceof Error ? err.message : "Gagal memuat rekaman";
        setData({ key: reload, segments: [], events: [], motion: [], error, partial: false });
      });
    return () => controller.abort();
  }, [camera, range, reload, withEvents]);

  // Jam yang masih direkam: segmen diambil lagi saat playlist dipasang, agar posisi tidak membeku.
  const liveHour = playing?.recording ? playing.hourStart : null;
  const attempt = playing?.attempt;
  useEffect(() => {
    if (liveHour === null) return;
    const controller = new AbortController();
    const hourEnd = liveHour + 3600;
    getJson(`api/${encodeURIComponent(camera)}/recordings?after=${liveHour}&before=${hourEnd}`, controller.signal)
      .then((raw) => {
        if (controller.signal.aborted) return;
        const fresh = parseRecordings(raw).filter((s) => s.end > liveHour && s.start < hourEnd);
        if (fresh.length === 0) return;
        setPlaying((p) => (p && p.attempt === attempt ? { ...p, segments: fresh } : p));
        setData((d) => {
          if (!d) return d;
          const others = d.segments.filter((s) => s.end <= liveHour || s.start >= hourEnd);
          return { ...d, segments: [...others, ...fresh].sort((a, b) => a.start - b.start) };
        });
      })
      // Gagal: posisi tetap diteruskan lurus dari segmen yang sudah ada.
      .catch(() => {});
    return () => controller.abort();
  }, [camera, liveHour, attempt]);

  const loading = data?.key !== reload;
  const segments = data?.segments ?? [];
  const events = data?.events ?? [];
  const blocks = mergeSegments(segments);
  const endOf = (e: ReviewItem) => e.end ?? e.start + 10;

  const nowSec = now ? Math.floor(now.getTime() / 1000) : range.end;

  const play = (time: number) => {
    const hourStart = Math.floor(time / 3600) * 3600;
    const hourEnd = hourStart + 3600;
    if (!blocks.some((b) => b.end > time && b.start < hourEnd)) {
      setNotice(`Tidak ada rekaman pada ${wibTime(time)}`);
      return;
    }
    setNotice(null);
    setFailed(false);
    setPosition(time);
    setPlaying((p) => {
      // Jam yang sama cukup digeser; playlist dimuat ulang hanya bila rekaman baru belum tercakup.
      const reuse = p?.hourStart === hourStart && !failed && time < (p.segments.at(-1)?.end ?? 0);
      const list = reuse ? p.segments : segments.filter((s) => s.end > hourStart && s.start < hourEnd);
      return {
        hourStart,
        segments: list,
        offset: mediaOffset(list, hourStart, time),
        seek: (p?.seek ?? 0) + 1,
        attempt: (p?.attempt ?? 0) + (reuse ? 0 : 1),
        recording: reuse ? p.recording : hourEnd > nowSec,
      };
    });
  };

  const jump = (time: number, direction: 1 | -1) => {
    const target = snapToRecording(blocks, Math.min(Math.max(time, range.start), range.end - 1), direction);
    if (target === null) setNotice("Tidak ada rekaman lagi ke arah itu");
    else play(target);
  };

  const starts = events.map((e) => e.start);
  const previous = previousEventTarget(starts, position, blocks);
  // Sebelum ada yang diputar, "berikutnya" mencakup event di awal hari.
  const next = adjacentEvent(starts, playing ? position : range.start - 1, 1);

  const selection = from !== null && to !== null && to > from ? { start: from, end: to } : null;
  const exportError =
    from === null || to === null
      ? null
      : to <= from
        ? "Waktu selesai harus setelah waktu mulai"
        : to - from > EXPORT_MAX_SEC
          ? "Rentang ekspor maksimal 60 menit"
          : from >= nowSec
            ? "Waktu mulai belum terjadi"
            : null;

  const exportRange = () => {
    if (!selection || exportError) return;
    const params = new URLSearchParams({
      tab: "export",
      cam: camera,
      start: String(selection.start),
      end: String(Math.min(selection.end, nowSec)),
    });
    router.push(`${pathname}?${params}`);
  };

  const timeInput = (label: string, value: number | null, set: (v: number | null) => void) => (
    <label className="flex items-center gap-2 text-xs font-medium text-ink-soft">
      {label}
      <input
        type="time"
        step={1}
        value={value === null ? "" : wibTime(value)}
        onChange={(e) => set(wibToEpoch(date, e.target.value))}
        className={`${field} tabular-nums`}
      />
    </label>
  );

  return (
    <div className="space-y-4">
      {playing && (
        <div className="mx-auto max-w-4xl space-y-2">
          <HlsVideo
            key={playing.attempt}
            src={vodUrl(camera, playing.hourStart, playing.hourStart + 3600)}
            startAt={playing.offset}
            seekId={playing.seek}
            playbackRate={rate}
            label={`Rekaman kamera ${cameraLabel}`}
            onTime={(s) => setPosition(wallTime(playing.segments, playing.hourStart, s, playing.recording))}
            onFail={() => setFailed(true)}
          />
          {failed && (
            <p role="alert" className={errorText}>
              Rekaman tidak dapat diputar. Ketuk timeline untuk mencoba lagi.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-semibold tabular-nums text-ink">{wibTime(position)} WIB</p>
        <button type="button" disabled={previous === null} onClick={() => previous !== null && jump(previous, 1)} className={`${chip(false)} inline-flex items-center gap-1.5`}>
          <SkipBack className="size-4" aria-hidden />
          Event sebelumnya
        </button>
        <button type="button" disabled={next === null} onClick={() => next !== null && jump(next, 1)} className={`${chip(false)} inline-flex items-center gap-1.5`}>
          <SkipForward className="size-4" aria-hidden />
          Event berikutnya
        </button>
        <div role="group" aria-label="Kecepatan putar" className="flex flex-wrap gap-1.5">
          {RATES.map((r) => (
            <button key={r} type="button" aria-pressed={rate === r} onClick={() => setRate(r)} className={chip(rate === r)}>
              {r}x
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setReload((v) => v + 1)} disabled={loading} className={`${chip(false)} inline-flex items-center gap-1.5`}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
          Muat Ulang
        </button>
      </div>

      <Timeline
        range={range}
        recordings={blocks}
        markers={events.map((e) => ({ id: e.id, start: e.start, end: endOf(e), alert: e.severity === "alert" }))}
        motion={data?.motion ?? []}
        current={position}
        selection={selection}
        onSeek={(time) => {
          if (!loading) play(time);
        }}
        onStep={(delta) => {
          if (loading) return;
          const direction = delta < 0 ? -1 : 1;
          // Home/End melompat ke ujung hari, lalu mencari rekaman ke arah dalam.
          const toEdge = Math.abs(delta) >= range.end - range.start;
          jump(position + delta, toEdge ? (direction === 1 ? -1 : 1) : direction);
        }}
        onSelect={(s) => {
          setFrom(s.start);
          setTo(s.end);
        }}
      />

      {!data ? (
        <p role="status" className="text-sm text-ink-muted">Memuat rekaman…</p>
      ) : data.error ? (
        <p role="alert" className={errorText}>{data.error}</p>
      ) : segments.length === 0 ? (
        <p role="status" className="text-sm text-ink-muted">Tidak ada rekaman pada tanggal ini.</p>
      ) : data.partial ? (
        <p role="status" className="text-sm text-ink-muted">Sebagian penanda tidak dapat dimuat.</p>
      ) : null}
      {notice && (
        <p role="status" className="text-sm text-ink-muted">{notice}</p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-stone-900/10 pt-4">
        {timeInput("Mulai", from, setFrom)}
        {timeInput("Selesai", to, setTo)}
        <button type="button" onClick={exportRange} disabled={!selection || exportError !== null} className={`${chip(true)} inline-flex items-center gap-1.5`}>
          <Scissors className="size-4" aria-hidden />
          Ekspor rentang ini
        </button>
        {exportError && (
          <p role="status" className={errorText}>{exportError}</p>
        )}
      </div>
    </div>
  );
}

export function PlaybackTab({ status }: { status: CctvStatus }) {
  const { config } = useConfig();
  const now = useNow(30_000);
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [frigateConfig, setFrigateConfig] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    // Gagal: batas tanggal memakai bawaan 7 hari.
    getJson("api/config", controller.signal)
      .then(setFrigateConfig)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const cameras = status.cameras.flatMap((c) => (c.frigate ? [{ name: c.frigate, label: c.label }] : []));
  const camera = cameras.find((c) => c.name === selected)?.name ?? cameras[0]?.name;

  if (!config || !now) return <p className="py-14 text-center text-sm text-ink-muted">Memuat rekaman…</p>;
  if (!camera) {
    return (
      <Glass className="py-14 text-center">
        <p className="text-sm text-ink-muted">Belum ada kamera Frigate di Perangkat.</p>
      </Glass>
    );
  }

  const nowSec = now.getTime() / 1000;
  const today = wibDate(nowSec);
  const oldest = wibDate(nowSec - retentionDays(frigateConfig, camera) * 86_400);
  const date = picked && picked >= oldest && picked <= today ? picked : today;

  return (
    <Glass className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-[17px] font-semibold text-ink">Rekaman</h2>
        <select aria-label="Kamera" value={camera} onChange={(e) => setSelected(e.target.value)} className={field}>
          {cameras.map((c) => (
            <option key={c.name} value={c.name}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="Tanggal rekaman"
          value={date}
          min={oldest}
          max={today}
          onChange={(e) => setPicked(e.target.value || null)}
          className={field}
        />
      </div>
      <DayView
        key={`${camera}|${date}`}
        camera={camera}
        cameraLabel={cameras.find((c) => c.name === camera)?.label ?? camera}
        date={date}
        withEvents={config.modules.frigateEvents}
      />
    </Glass>
  );
}
