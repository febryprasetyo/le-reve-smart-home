"use client";

import { useEffect, useState } from "react";
import type { TodayPayload } from "@/lib/today";

const REFRESH_MS = 30 * 60_000;

export function useToday(): TodayPayload | null {
  const [data, setData] = useState<TodayPayload | null>(null);

  useEffect(() => {
    let alive = true;
    const run = () =>
      fetch("/api/today", { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<TodayPayload>) : null))
        .then((d) => alive && d && setData(d))
        .catch(() => {});
    run();
    const t = setInterval(run, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  return data;
}
