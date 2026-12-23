"use client";

import { useEffect, useState } from "react";
import { formatUptime, mapStats, type SystemStats } from "@/lib/cctv/stats";
import type { CctvStatus } from "@/lib/cctv/types";
import { CardTitle, Dot, Glass } from "../ui";
import { LogsCard, RestartCard } from "./FrigateAdmin";

const POLL_MS = 5000;
const TIMEOUT_MS = 15_000;

const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const fmtSize = (mb: number) => (mb >= 1024 ? `${fmt(mb / 1024)} GB` : `${fmt(mb)} MB`);

const cell = "px-2 py-2 text-right tabular-nums first:pl-0 first:text-left last:pr-0";

type Result = { stats: SystemStats | null; error: string | null };

function useStats(version: string | null): Result {
  const [result, setResult] = useState<Result>({ stats: null, error: null });

  useEffect(() => {
    let disposed = false;
    let current: AbortController | null = null;
    let loading = false;
    const load = async () => {
      // Muatan yang masih berjalan tidak ditumpuk, jadi respons lama tidak bisa menimpa yang baru.
      if (loading || document.hidden) return;
      loading = true;
      // Tanpa AbortSignal.any/timeout: belum ada di Safari lama.
      const controller = new AbortController();
      current = controller;
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetch("/api/cctv/frigate/api/stats", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const stats = mapStats(await res.json(), version);
        if (!disposed) setResult({ stats, error: null });
      } catch {
        if (!disposed) setResult((r) => ({ stats: r.stats, error: "Gagal memuat status sistem" }));
      } finally {
        clearTimeout(timeout);
        loading = false;
      }
    };
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => {
      disposed = true;
      current?.abort();
      clearInterval(timer);
    };
  }, [version]);

  return result;
}

function Storage({ storage }: { storage: SystemStats["storage"] }) {
  if (!storage) return <p className="text-sm text-ink-muted">Data penyimpanan tidak tersedia.</p>;
  const percent = Math.min(100, Math.round((storage.usedMb / storage.totalMb) * 100));
  const text = `${fmtSize(storage.usedMb)} terpakai dari ${fmtSize(storage.totalMb)} (${percent}%)`;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium tabular-nums text-ink">{text}</p>
      <div
        role="meter"
        aria-label="Penyimpanan rekaman"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={text}
        className="h-3 overflow-hidden rounded-full bg-track"
      >
        <div className="h-full rounded-full bg-amber-500" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function SystemTab({ status }: { status: CctvStatus }) {
  const { stats, error } = useStats(status.version);
  const errorLine = error && (
    <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
      {stats ? `${error}. Menampilkan data terakhir.` : error}
    </p>
  );

  if (!stats) {
    return (
      <Glass className="py-14 text-center">
        {errorLine || (
          <p role="status" className="text-sm text-ink-muted">
            Memuat status sistem…
          </p>
        )}
      </Glass>
    );
  }

  const cameras = status.cameras.flatMap((c) =>
    c.frigate ? [{ id: c.id, label: c.label, stat: stats.cameras.find((s) => s.name === c.frigate) }] : [],
  );

  return (
    <div className="space-y-5">
      {errorLine}

      <div className="grid gap-5 md:grid-cols-2">
        <Glass>
          <CardTitle>Frigate</CardTitle>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-ink-muted">Versi</dt>
              <dd className="break-words font-semibold text-ink">{stats.version ?? "Tidak diketahui"}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Aktif selama</dt>
              <dd className="font-semibold text-ink">{formatUptime(stats.uptimeSec)}</dd>
            </div>
          </dl>
        </Glass>

        <Glass>
          <CardTitle>Detektor</CardTitle>
          {stats.detectors.length === 0 ? (
            <p className="text-sm text-ink-muted">Tidak ada data detektor.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {stats.detectors.map((d) => (
                <li key={d.name} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-ink-soft">{d.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink">{fmt(d.inferenceMs)} ms</span>
                </li>
              ))}
            </ul>
          )}
        </Glass>
      </div>

      <Glass>
        <CardTitle>Kamera</CardTitle>
        {cameras.length === 0 ? (
          <p className="text-sm text-ink-muted">Belum ada kamera Frigate di Perangkat.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-ink">
              <thead className="text-xs text-ink-muted">
                <tr>
                  <th scope="col" className={cell}>Kamera</th>
                  <th scope="col" className={cell}>FPS</th>
                  <th scope="col" className={cell}>FPS deteksi</th>
                  <th scope="col" className={cell}>FPS dilewati</th>
                </tr>
              </thead>
              <tbody>
                {cameras.map(({ id, label, stat }) => (
                  <tr key={id} className="border-t border-stone-900/10">
                    <th scope="row" className={`${cell} font-medium`}>
                      <span className="flex items-center gap-2">
                        {stat && <Dot ok={stat.online} />}
                        <span>
                          {label}
                          <span className="block text-xs font-normal text-ink-muted">
                            {!stat ? "Tidak ada data" : stat.online ? "Online" : "Offline"}
                          </span>
                        </span>
                      </span>
                    </th>
                    <td className={cell}>{stat ? fmt(stat.cameraFps) : "–"}</td>
                    <td className={cell}>{stat ? fmt(stat.detectFps) : "–"}</td>
                    <td className={cell}>{stat?.skippedFps === undefined ? "–" : fmt(stat.skippedFps)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Glass>

      <Glass>
        <CardTitle>Penyimpanan</CardTitle>
        <Storage storage={stats.storage} />
      </Glass>

      <LogsCard />
      <RestartCard />
    </div>
  );
}
