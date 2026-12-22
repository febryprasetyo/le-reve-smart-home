"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ENTITIES, type HassEntity, type StatesPayload } from "@/lib/entities";

const POLL_MS = 3000;
const HISTORY_LEN = 24;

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
  const [payload, setPayload] = useState<StatesPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ power: number[]; humidity: number[] }>({ power: [], humidity: [] });
  // Di mode demo, perubahan disimpan lokal supaya tidak tertimpa data contoh.
  const overrides = useRef<Record<string, Patch>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/states", { cache: "no-store" });
      const data = (await res.json()) as StatesPayload;
      if (data.mode === "demo") {
        for (const [id, p] of Object.entries(overrides.current)) data.states[id] = applyPatch(data.states[id], id, p);
      } else {
        overrides.current = {};
      }
      setPayload(data);
      setError(data.haOnline || data.mode === "demo" ? null : "Home Assistant tidak bisa dihubungi");
      setHistory((h) => {
        const p = num(data.states[ENTITIES.power.id]);
        const hu = num(data.states[ENTITIES.humidity.id]);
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
    async (domain: string, service: string, data: { entity_id: string } & Record<string, unknown>, optimistic?: Patch) => {
      if (optimistic) {
        if (payload?.mode === "demo") {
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
      const res = await fetch(`/api/services/${domain}/${service}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) setError("Perintah gagal dikirim ke Home Assistant");
      if (payload?.mode !== "demo") setTimeout(load, 600);
    },
    [payload?.mode, load],
  );

  return {
    states: payload?.states ?? {},
    mode: payload?.mode ?? null,
    loading: payload === null,
    error,
    history,
    callService,
  };
}

export type Hass = ReturnType<typeof useHass>;
