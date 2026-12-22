"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useHass, type Hass } from "./useHass";

// Satu koneksi/polling HA untuk semua halaman, supaya data tidak dimuat ulang saat pindah menu.
const HassContext = createContext<Hass | null>(null);

export function HassProvider({ children }: { children: ReactNode }) {
  const hass = useHass();
  return <HassContext.Provider value={hass}>{children}</HassContext.Provider>;
}

export function useHassContext(): Hass {
  const hass = useContext(HassContext);
  if (!hass) throw new Error("useHassContext harus dipakai di dalam <HassProvider>");
  return hass;
}
