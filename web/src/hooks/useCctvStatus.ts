"use client";

import { useCallback, useEffect, useState } from "react";
import type { CctvStatus } from "@/lib/cctv/types";

const REFRESH_MS = 30_000;

export function useCctvStatus(): { status: CctvStatus | null; error: boolean; refresh: () => void } {
  const [status, setStatus] = useState<CctvStatus | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    const run = () =>
      fetch("/api/cctv/status", { cache: "no-store" })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json() as Promise<CctvStatus>;
        })
        .then((s) => {
          if (!alive) return;
          setStatus(s);
          setError(false);
        })
        .catch(() => alive && setError(true));
    run();
    const t = setInterval(run, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  return { status, error, refresh };
}
