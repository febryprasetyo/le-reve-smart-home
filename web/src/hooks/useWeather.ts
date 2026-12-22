"use client";

import { useEffect, useState } from "react";
import type { WeatherPayload } from "@/lib/weather";

const REFRESH_MS = 10 * 60_000;

// Satu permintaan bersama untuk semua kartu yang memakai data cuaca di halaman yang sama.
let shared: { at: number; promise: Promise<WeatherPayload> } | null = null;

function load(): Promise<WeatherPayload> {
  if (shared && Date.now() - shared.at < REFRESH_MS / 2) return shared.promise;
  const promise = fetch("/api/weather", { cache: "no-store" }).then(async (res) => {
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? "Gagal memuat cuaca");
    return body as WeatherPayload;
  });
  shared = { at: Date.now(), promise };
  promise.catch(() => {
    shared = null;
  });
  return promise;
}

export function useWeather() {
  const [data, setData] = useState<WeatherPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const run = () =>
      load()
        .then((d) => alive && (setData(d), setError(null)))
        .catch((e: Error) => alive && setError(e.message));
    run();
    const t = setInterval(run, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  return { data, error, loading: !data && !error };
}
