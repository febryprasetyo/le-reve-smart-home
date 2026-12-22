"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { positionToTime, STEP_SEC, wibTime, type Segment } from "@/lib/cctv/timeline";

const DRAG_PX = 6;
const PAGE_SEC = 3600;
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

export type TimelineMarker = { id: string; start: number; end: number; alert: boolean };

type Props = {
  range: Segment;
  recordings: Segment[];
  markers: TimelineMarker[];
  motion: number[];
  current: number;
  selection: Segment | null;
  onSeek: (time: number) => void;
  onStep: (delta: number) => void;
  onSelect: (selection: Segment) => void;
};

export function Timeline({ range, recordings, markers, motion, current, selection, onSeek, onStep, onSelect }: Props) {
  const drag = useRef<{ x: number; time: number; moved: boolean } | null>(null);
  const [preview, setPreview] = useState<Segment | null>(null);
  const length = range.end - range.start;

  const span = ({ start, end }: Segment) => {
    const left = Math.max(start, range.start);
    const width = Math.max(Math.min(end, range.end) - left, 0);
    return { left: `${((left - range.start) / length) * 100}%`, width: `${(width / length) * 100}%` };
  };

  const timeAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return positionToTime(e.clientX - box.left, box.width, range);
  };
  // Ujung kanan dibatasi 23:59:59 agar tidak tampil sebagai 00:00:00.
  const between = (a: number, b: number) => ({
    start: Math.floor(Math.min(a, b)),
    end: Math.min(Math.ceil(Math.max(a, b)), range.end - 1),
  });

  const cancel = () => {
    drag.current = null;
    setPreview(null);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: -STEP_SEC,
      ArrowRight: STEP_SEC,
      ArrowDown: -STEP_SEC,
      ArrowUp: STEP_SEC,
      PageDown: -PAGE_SEC,
      PageUp: PAGE_SEC,
      Home: -length,
      End: length,
    };
    if (!(e.key in steps)) return;
    e.preventDefault();
    onStep(steps[e.key]);
  };

  const shown = preview ?? selection;

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Timeline rekaman 24 jam"
        aria-valuemin={range.start}
        aria-valuemax={range.end}
        aria-valuenow={Math.floor(current)}
        aria-valuetext={wibTime(current)}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, time: timeAt(e), moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          d.moved ||= Math.abs(e.clientX - d.x) > DRAG_PX;
          if (d.moved) setPreview(between(d.time, timeAt(e)));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d) return;
          cancel();
          if (d.moved) onSelect(between(d.time, timeAt(e)));
          else onSeek(d.time);
        }}
        onPointerCancel={cancel}
        // pan-y: geser vertikal di HP tetap menggulir halaman.
        className="relative h-20 cursor-pointer touch-pan-y select-none overflow-hidden rounded-xl bg-track"
      >
        {recordings.map((r) => (
          <span key={r.start} className="absolute inset-y-0 bg-amber-500/25" style={span(r)} />
        ))}
        {motion.map((level, i) =>
          level > 0 ? (
            <span
              key={i}
              className="absolute bottom-0 bg-stone-500/60"
              style={{ left: `${(i / motion.length) * 100}%`, width: `${100 / motion.length}%`, height: `${level * 60}%` }}
            />
          ) : null,
        )}
        {markers.map((m) => (
          <span
            key={m.id}
            className={`absolute top-0 min-w-0.5 ${m.alert ? "h-5 bg-red-600" : "h-3 bg-amber-600"}`}
            style={span(m)}
          />
        ))}
        {shown && <span className="absolute inset-y-0 border-x-2 border-sky-600 bg-sky-500/30" style={span(shown)} />}
        <span
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink"
          style={{ left: `${Math.min(Math.max((current - range.start) / length, 0), 1) * 100}%` }}
        />
      </div>
      <div aria-hidden className="mt-1 flex justify-between text-[11px] tabular-nums text-ink-muted">
        {HOURS.map((h) => (
          <span key={h} className={h % 6 ? "hidden sm:inline" : ""}>
            {String(h).padStart(2, "0")}
          </span>
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        Blok kuning: rekaman · batang abu: gerakan · garis merah: peringatan · garis jingga: deteksi. Ketuk untuk memutar,
        geser untuk memilih rentang.
      </p>
    </div>
  );
}
