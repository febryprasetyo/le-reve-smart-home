"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Expand, Video } from "lucide-react";
import { paginate } from "@/lib/cctv/live";
import type { CctvStatus } from "@/lib/cctv/types";
import { Glass } from "../ui";
import { LivePlayer } from "./LivePlayer";

const expandId = (cameraId: string) => `cctv-expand-${cameraId}`;

const GRID_KEY = "lereve-cctv-grid";
// Pilihan 1/4/9 kamera = 1/2/3 kolom; di HP selalu satu kolom.
const GRID_COLUMNS = { 1: "grid-cols-1", 4: "grid-cols-1 sm:grid-cols-2", 9: "grid-cols-1 sm:grid-cols-3" };
type GridSize = keyof typeof GRID_COLUMNS;
const GRID_SIZES: GridSize[] = [1, 4, 9];
const pageButton =
  "min-h-11 rounded-full bg-chip px-4 text-sm font-semibold text-ink transition enabled:hover:bg-track disabled:cursor-not-allowed disabled:opacity-50";

/** Hanya dipanggil di browser: tab ini baru dirender setelah status dimuat. */
function readGrid(): GridSize {
  try {
    const saved = Number(localStorage.getItem(GRID_KEY));
    return GRID_SIZES.find((s) => s === saved) ?? 4;
  } catch {
    return 4;
  }
}

export function LiveTab({ status }: { status: CctvStatus }) {
  const [grid, setGrid] = useState<GridSize>(readGrid);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const { cameras, mode, remote } = status;
  // Hanya kamera di halaman ini yang dipasang, jadi paling banyak `grid` stream berjalan.
  const view = paginate(cameras, grid, page);
  const selected = cameras.find((c) => c.id === selectedId);
  const lastSelected = useRef<string | null>(null);

  // Setelah kembali ke grid, fokus keyboard dikembalikan ke tombol kamera tadi.
  useEffect(() => {
    if (selectedId) lastSelected.current = selectedId;
    else if (lastSelected.current) {
      document.getElementById(expandId(lastSelected.current))?.focus();
      lastSelected.current = null;
    }
  }, [selectedId]);

  const chooseGrid = (size: GridSize) => {
    // Kamera pertama yang sedang terlihat tetap ada di halaman baru.
    setPage(Math.floor((view.page * grid) / size));
    setGrid(size);
    try {
      localStorage.setItem(GRID_KEY, String(size));
    } catch {
      // Penyimpanan diblokir: pilihan hanya berlaku sampai halaman ditutup.
    }
  };

  return (
    <div className="space-y-4">
      {mode === "ha" && (
        <p role="status" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-ink">
          Frigate tidak terhubung — menampilkan snapshot Home Assistant
        </p>
      )}

      {cameras.length === 0 ? (
        <Glass className="border-dashed border-stone-900/20 py-14 text-center">
          <Video className="mx-auto size-9 text-ink-muted" aria-hidden />
          <p className="mt-3 text-sm text-ink-muted">
            Belum ada kamera. Tambahkan di{" "}
            <Link href="/perangkat" className="font-semibold text-ink underline underline-offset-2">
              Perangkat
            </Link>
            .
          </p>
        </Glass>
      ) : selected ? (
        <div className="space-y-3">
          <button
            type="button"
            autoFocus
            onClick={() => setSelectedId(null)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-chip px-4 text-sm font-semibold text-ink"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Semua kamera
          </button>
          <LivePlayer camera={selected} mode={mode} remote={remote} />
        </div>
      ) : (
        <>
          <div role="group" aria-label="Jumlah kamera per tampilan" className="flex gap-1.5">
            {GRID_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={grid === size}
                aria-label={`Tampilan ${size} kamera`}
                onClick={() => chooseGrid(size)}
                className={`size-10 rounded-full text-sm font-semibold tabular-nums transition ${
                  grid === size ? "bg-amber-500 text-white" : "bg-chip text-ink-soft hover:text-ink"
                }`}
              >
                {size}
              </button>
            ))}
          </div>
          <ul className={`grid gap-3 ${GRID_COLUMNS[grid]}`}>
            {view.items.map((camera) => (
              <li
                key={camera.id}
                // Klik pada gambar memperbesar; tombol di dalam player tetap bekerja sendiri.
                onClick={(e) => {
                  if (document.fullscreenElement) return;
                  if (!(e.target as HTMLElement).closest("button")) setSelectedId(camera.id);
                }}
                className="min-w-0 cursor-pointer"
              >
                <LivePlayer camera={camera} mode={mode} remote={remote} compact={grid !== 1} />
                <button
                  id={expandId(camera.id)}
                  type="button"
                  onClick={() => setSelectedId(camera.id)}
                  className="mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-soft transition hover:bg-track hover:text-ink"
                >
                  <Expand className="size-3.5" aria-hidden />
                  Perbesar {camera.label}
                </button>
              </li>
            ))}
          </ul>
          {view.pages > 1 && (
            <nav aria-label="Halaman kamera" className="flex items-center justify-center gap-3">
              <button type="button" disabled={view.page === 0} onClick={() => setPage(view.page - 1)} className={pageButton}>
                Sebelumnya
              </button>
              <p role="status" className="text-sm tabular-nums text-ink-muted">
                Halaman {view.page + 1} dari {view.pages}
              </p>
              <button type="button" disabled={view.page === view.pages - 1} onClick={() => setPage(view.page + 1)} className={pageButton}>
                Berikutnya
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
