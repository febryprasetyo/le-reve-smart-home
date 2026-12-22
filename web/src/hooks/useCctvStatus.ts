"use client";

import { useCallback, useEffect, useState } from "react";
import type { CctvStatus } from "@/lib/cctv/types";

const REFRESH_MS = 30_000;

export function useCctvStatus(): { status: CctvStatus | null; refresh: () => void } {
  const [status, setStatus] = useState<CctvStatus | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    const run = () =>
      fetch("/api/cctv/status", { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<CctvStatus>) : null))
        .then((s) => alive && s && setStatus(s))
        .catch(() => {});
    run();
    const t = setInterval(run, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  return { status, refresh };
}
