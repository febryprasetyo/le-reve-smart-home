"use client";

import type { ReactNode } from "react";
import { useConfig } from "@/hooks/ConfigProvider";
import { useHassContext } from "@/hooks/HassProvider";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

/** Kerangka bersama semua halaman: panel linen hangat, menu samping, header, dan banner error. */
export function Shell({ children }: { children: ReactNode }) {
  const hass = useHassContext();
  const { config } = useConfig();
  const appName = config?.branding.appName?.trim() || "Le Rêve";

  return (
    <div className="min-h-screen">
      <div className="glass-shell flex min-h-screen gap-6 rounded-none border-0 px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-[max(1.5rem,env(safe-area-inset-top))] lg:pt-6 lg:pb-6 fit:h-dvh fit:min-h-0 xl:gap-5 fit:overflow-hidden xl:p-5">
        <Sidebar />
        <main className="min-w-0 flex-1 space-y-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:space-y-5 lg:pb-0 fit:flex fit:min-h-0 fit:flex-col fit:gap-4 fit:space-y-0">
          <TopBar hass={hass} />

          {hass.error && hass.mode !== "unconfigured" && (
            <p role="alert" className="rounded-2xl border border-red-600/30 bg-red-50/90 px-4 py-3 text-sm text-red-800">
              {hass.error}. Data yang tampil mungkin tidak terbaru.
            </p>
          )}

          {hass.loading && (
            <p className="py-20 text-center text-ink-muted">Menghubungkan {appName} ke Home Assistant...</p>
          )}
          {/* Halaman selalu dirender (hanya disembunyikan saat memuat) agar validasi instant navigation Next.js lolos.
              Desktop lebar: area ini mengisi sisa tinggi layar dan digulir bila isinya lebih panjang. */}
          <div
            hidden={hass.loading}
            aria-busy={hass.loading}
            className="fit:-mx-1 fit:min-h-0 fit:flex-1 fit:overflow-y-auto fit:px-1"
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

/** Judul halaman untuk menu selain Beranda. */
export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      {subtitle && <p className="text-sm text-ink-muted">{subtitle}</p>}
    </div>
  );
}
