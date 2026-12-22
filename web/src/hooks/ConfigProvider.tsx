"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { PublicAppConfig } from "@/lib/config-schema";

export type ConfigContextValue = {
  config: PublicAppConfig | null;
  loading: boolean;
  error: string | null;
  refreshConfig: () => Promise<void>;
};

const ConfigContext = createContext<ConfigContextValue | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicAppConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const res = await fetch("/api/config", {
        cache: "no-store",
        signal,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Gagal memuat konfigurasi (${res.status})`);
      }
      const data = (await res.json()) as PublicAppConfig;
      if (signal?.aborted) return;
      setConfig(data);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : "Tidak dapat memuat konfigurasi aplikasi.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function run() {
      try {
        const res = await fetch("/api/config", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `Gagal memuat konfigurasi (${res.status})`);
        }
        const data = (await res.json()) as PublicAppConfig;
        if (controller.signal.aborted) return;
        setConfig(data);
        setError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Tidak dapat memuat konfigurasi aplikasi.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void run();
    return () => controller.abort();
  }, []);

  const refreshConfig = useCallback(async (): Promise<void> => {
    setError(null);
    await loadConfig();
  }, [loadConfig]);

  const value = useMemo<ConfigContextValue>(
    () => ({ config, loading, error, refreshConfig }),
    [config, loading, error, refreshConfig]
  );

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

export function useConfig(): ConfigContextValue {
  const ctx = useContext(ConfigContext);
  if (!ctx) {
    throw new Error("useConfig harus dipakai di dalam <ConfigProvider>");
  }
  return ctx;
}
