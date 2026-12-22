"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useConfig } from "@/hooks/ConfigProvider";

export function SetupGuard({ children }: { children: ReactNode }) {
  const { config, loading, error, refreshConfig } = useConfig();
  const router = useRouter();
  const needsSetup = !loading && config !== null && !config.setup.completed;

  useEffect(() => {
    if (needsSetup) {
      router.replace("/setup");
    }
  }, [needsSetup, router]);

  if (needsSetup) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="glass max-w-sm rounded-[28px] p-6 text-center">
          <p className="text-base font-semibold text-ink">Menyiapkan Setup Wizard</p>
          <p className="mt-1.5 text-sm text-ink-muted">Mengarahkan ke halaman pengaturan awal...</p>
        </div>
      </div>
    );
  }

  if (error && !config && !loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div role="alert" className="glass max-w-md rounded-[28px] p-6 text-center">
          <p className="text-base font-semibold text-ink">Konfigurasi gagal dimuat</p>
          <p className="mt-1.5 text-sm text-ink-muted">{error}</p>
          <button
            type="button"
            onClick={() => {
              void refreshConfig();
            }}
            className="mt-4 min-h-11 rounded-full bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-amber-600"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
