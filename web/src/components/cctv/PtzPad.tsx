"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ZoomIn, ZoomOut } from "lucide-react";
import { createPtzHold, type PtzHold } from "@/lib/cctv/ptz-hold";
import type { CctvCamera } from "@/lib/cctv/types";
import { sendControl } from "./sendControl";

const HOLD_BUTTONS = [
  { action: "move", argument: "left", label: "Gerak kiri", Icon: ChevronLeft },
  { action: "move", argument: "up", label: "Gerak atas", Icon: ChevronUp },
  { action: "move", argument: "down", label: "Gerak bawah", Icon: ChevronDown },
  { action: "move", argument: "right", label: "Gerak kanan", Icon: ChevronRight },
  { action: "zoom", argument: "in", label: "Perbesar gambar", Icon: ZoomIn },
  { action: "zoom", argument: "out", label: "Perkecil gambar", Icon: ZoomOut },
] as const;

const isActivationKey = (key: string) => key === " " || key === "Enter";

export function PtzPad({ camera }: { camera: CctvCamera }) {
  const [presets, setPresets] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const holdRef = useRef<PtzHold>(null);

  useEffect(() => {
    const hold = createPtzHold(
      (step, signal) => sendControl({ kind: "ptz", camera: camera.id, ...step }, signal),
      setError,
    );
    holdRef.current = hold;
    const onHide = () => hold.unload();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hold.unload();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      // Jangan biarkan kamera terus bergerak bila tombol hilang saat masih ditekan.
      hold.release();
    };
  }, [camera.id]);

  useEffect(() => {
    if (!camera.frigate) return;
    const controller = new AbortController();
    fetch(`/api/cctv/frigate/api/${encodeURIComponent(camera.frigate)}/ptz/info`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const info = (await res.json()) as { presets?: unknown };
        setPresets(Array.isArray(info.presets) ? info.presets.filter((v) => typeof v === "string") : []);
      })
      // Tanpa daftar preset, tombol arah tetap berfungsi.
      .catch(() => {});
    return () => controller.abort();
  }, [camera.frigate]);

  const stop = () => holdRef.current?.release();

  return (
    <div
      role="group"
      aria-label={`Kendali PTZ ${camera.label}`}
      // Ketukan di sela tombol tidak boleh memperbesar kamera di grid.
      onClick={(e) => e.stopPropagation()}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap gap-1.5">
        {HOLD_BUTTONS.map(({ action, argument, label, Icon }) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            onPointerDown={(e) => {
              if (e.button === 0) holdRef.current?.press(action, argument);
            }}
            onPointerUp={stop}
            onPointerCancel={stop}
            onPointerLeave={stop}
            onBlur={stop}
            onKeyDown={(e) => {
              if (!isActivationKey(e.key)) return;
              e.preventDefault();
              if (!e.repeat) holdRef.current?.press(action, argument);
            }}
            onKeyUp={(e) => {
              if (!isActivationKey(e.key)) return;
              e.preventDefault();
              stop();
            }}
            // Klik tanpa pointer (pembaca layar) tidak punya "lepas": kirim gerak singkat.
            onClick={(e) => {
              if (e.detail === 0) holdRef.current?.tap(action, argument);
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="grid size-11 touch-none select-none place-items-center rounded-full bg-chip text-ink transition active:bg-amber-500 active:text-white"
          >
            <Icon className="size-5" aria-hidden />
          </button>
        ))}
      </div>
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => holdRef.current?.preset(preset)}
              aria-label={`Ke posisi ${preset}`}
              className="min-h-11 rounded-full bg-chip px-4 text-xs font-semibold text-ink transition hover:bg-track"
            >
              {preset}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
