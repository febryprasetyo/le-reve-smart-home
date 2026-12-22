"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ZoomIn, ZoomOut } from "lucide-react";
import { cameraInfo } from "@/lib/cctv/control";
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
  const holdingRef = useRef(false);
  // Perintah dikirim berurutan supaya "stop" tidak mendahului "move".
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  const send = useCallback(
    (action: "move" | "zoom" | "preset" | "stop", argument?: string) => {
      queueRef.current = queueRef.current
        .then(() => sendControl({ kind: "ptz", camera: camera.id, action, argument }))
        .then(setError);
    },
    [camera.id],
  );

  const stop = useCallback(() => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    send("stop");
  }, [send]);

  // Jangan biarkan kamera terus bergerak bila tombol hilang saat masih ditekan.
  useEffect(() => stop, [stop]);

  useEffect(() => {
    if (!camera.frigate) return;
    const name = camera.frigate;
    const controller = new AbortController();
    fetch("/api/cctv/frigate/api/config", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const config = (await res.json()) as { cameras?: Record<string, unknown> };
        setPresets(cameraInfo(config.cameras?.[name]).presets);
      })
      // Tanpa daftar preset, tombol arah tetap berfungsi.
      .catch(() => {});
    return () => controller.abort();
  }, [camera.frigate]);

  const start = (action: "move" | "zoom", argument: string) => {
    if (holdingRef.current) return;
    holdingRef.current = true;
    send(action, argument);
  };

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
              if (e.button === 0) start(action, argument);
            }}
            onPointerUp={stop}
            onPointerCancel={stop}
            onPointerLeave={stop}
            onBlur={stop}
            onKeyDown={(e) => {
              if (!isActivationKey(e.key)) return;
              e.preventDefault();
              if (!e.repeat) start(action, argument);
            }}
            onKeyUp={(e) => {
              if (isActivationKey(e.key)) stop();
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
              onClick={() => send("preset", preset)}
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
