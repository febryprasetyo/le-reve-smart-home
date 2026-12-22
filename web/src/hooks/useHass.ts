"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HassEntity, StatesPayload } from "@/lib/entities";
import { useConfig } from "./ConfigProvider";

const POLL_MS = 3000;
const HISTORY_LEN = 24;

type RuntimeMode = "live" | "unconfigured" | "demo";
type RuntimeStatesPayload = Omit<StatesPayload, "mode"> & { mode: RuntimeMode };
type Patch = { state?: string; attributes?: Record<string, unknown> };

function applyPatch(base: HassEntity | undefined, id: string, p: Patch): HassEntity {
  return {
    entity_id: id,
    state: p.state ?? base?.state ?? "unknown",
    attributes: { ...base?.attributes, ...p.attributes },
    last_changed: base?.last_changed ?? new Date().toISOString(),
  };
}

function num(s: HassEntity | undefined): number | null {
  const n = Number(s?.state);
  return s && Number.isFinite(n) ? n : null;
}

export function useHass() {
  const { config } = useConfig();
  const powerId = config?.slots.power?.entityId ?? "";
  const humidityId = config?.slots.humidity?.entityId ?? "";

  const powerIdRef = useRef(powerId);
  const humidityIdRef = useRef(humidityId);
  useEffect(() => {
    powerIdRef.current = powerId;
    humidityIdRef.current = humidityId;
  }, [powerId, humidityId]);

  const [payload, setPayload] = useState<RuntimeStatesPayload | null>(null);
  const modeRef = useRef<RuntimeMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ power: number[]; humidity: number[] }>({ power: [], humidity: [] });
  // Di mode demo, perubahan disimpan lokal supaya tidak tertimpa data contoh.
  const overrides = useRef<Record<string, Patch>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/states", { cache: "no-store" });
      const data = (await res.json()) as RuntimeStatesPayload;
      if (data.mode === "demo") {
        for (const [id, p] of Object.entries(overrides.current)) data.states[id] = applyPatch(data.states[id], id, p);
      } else {
        overrides.current = {};
      }
      modeRef.current = data.mode;
      setPayload(data);
      const isOk = data.haOnline || data.mode === "demo" || data.mode === "unconfigured";
      setError(isOk ? null : "Home Assistant tidak bisa dihubungi");
      setHistory((h) => {
        const pId = powerIdRef.current;
        const hId = humidityIdRef.current;
        const p = pId ? num(data.states[pId]) : null;
        const hu = hId ? num(data.states[hId]) : null;
        return {
          power: p === null ? h.power : [...h.power, p].slice(-HISTORY_LEN),
          humidity: hu === null ? h.humidity : [...h.humidity, hu].slice(-HISTORY_LEN),
        };
      });
    } catch {
      setError("Server dashboard tidak bisa dihubungi");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  const callService = useCallback(
    async (
      domain: string,
      service: string,
      data: { entity_id: string } & Record<string, unknown>,
      optimistic?: Patch,
    ): Promise<boolean> => {
      const currentMode = modeRef.current;
      if (optimistic) {
        if (currentMode === "demo") {
          const prev = overrides.current[data.entity_id] ?? {};
          overrides.current[data.entity_id] = {
            state: optimistic.state ?? prev.state,
            attributes: { ...prev.attributes, ...optimistic.attributes },
          };
        }
        setPayload((p) =>
          p ? { ...p, states: { ...p.states, [data.entity_id]: applyPatch(p.states[data.entity_id], data.entity_id, optimistic) } } : p,
        );
      }
      try {
        const res = await fetch(`/api/services/${domain}/${service}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        if (!res.ok) {
          setError("Perintah gagal dikirim ke Home Assistant");
          return false;
        }
        if (currentMode !== "demo") setTimeout(load, 600);
        return true;
      } catch {
        setError("Perintah gagal dikirim ke Home Assistant");
        return false;
      }
    },
    [load],
  );

  return {
    states: payload?.states ?? {},
    mode: payload?.mode ?? null,
    loading: payload === null,
    error,
    history,
    callService,
    refreshStates: load,
  };
}

export type Hass = ReturnType<typeof useHass>;
