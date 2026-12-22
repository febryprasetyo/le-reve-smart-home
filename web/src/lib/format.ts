"use client";

import { useEffect, useState } from "react";
import type { HassEntity } from "@/lib/entities";

/** Waktu sekarang, diperbarui tiap detik. null saat render server agar tidak terjadi hydration mismatch. */
export function useNow(intervalMs = 1000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [intervalMs]);
  return now;
}

export const fmtTime = (d: Date, seconds = false) =>
  d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined }).replace(/\./g, ":");

export const fmtDate = (d: Date) =>
  d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric" });

/** Versi ringkas untuk layar HP, mis. "Sel, 22 Des". */
export const fmtDateShort = (d: Date) => d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });

export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}j ${m}m` : `${m} mnt`;
}

export function fmtAgo(iso: string, now: Date): string {
  const ms = now.getTime() - new Date(iso).getTime();
  return ms < 60_000 ? "baru saja" : `${fmtDuration(ms)} lalu`;
}

export function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 18) return "Selamat sore";
  return "Selamat malam";
}

export function fmtSpeed(entity: HassEntity | undefined): string | null {
  if (!entity) return null;
  const raw = Number(entity.state);
  if (!Number.isFinite(raw) || raw < 0) return null;

  const origUnit = String(entity.attributes?.unit_of_measurement ?? "Mbps").trim();
  const unit = origUnit.toLowerCase();
  let bps: number;
  if (origUnit === "MB/s") bps = raw * 8_000_000;
  else if (origUnit === "KB/s" || origUnit === "kB/s") bps = raw * 8_000;
  else if (origUnit === "B/s") bps = raw * 8;
  else if (unit === "mbps" || unit === "mbit/s" || unit === "mb/s") bps = raw * 1_000_000;
  else if (unit === "kbps" || unit === "kbit/s" || unit === "kb/s") bps = raw * 1_000;
  else if (unit === "bps" || unit === "bit/s") bps = raw;
  else bps = raw * 1_000_000;

  if (bps >= 1_000_000) {
    const mbps = bps / 1_000_000;
    return `${mbps >= 100 ? Math.round(mbps) : mbps.toFixed(1)} Mbps`;
  }
  return `${Math.round(bps / 1_000)} Kbps`;
}
