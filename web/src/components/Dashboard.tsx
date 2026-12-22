"use client";

import { useHassContext } from "@/hooks/HassProvider";
import { ActivityCard, MikrotikCard } from "./BottomCards";
import { AcCard, CameraCard, LightsCard } from "./DeviceCards";
import { PrayerAgendaCard, WeatherCard } from "./InfoCards";
import { AirQualityCard, HumidityCard, PowerCard } from "./StatCards";

export function Dashboard() {
  const hass = useHassContext();

  // Setiap sel memakai `grid` agar kartu di dalamnya mengisi penuh tinggi baris (tidak naik-turun).
  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 fit:h-full xl:grid-cols-12 fit:grid-rows-[minmax(0,1.65fr)_minmax(0,1fr)] xl:gap-4">
      <div className="grid grid-rows-[minmax(0,1fr)_auto] gap-4 sm:gap-5 fit:min-h-0 xl:gap-4 xl:col-span-4">
        <WeatherCard />
        <PrayerAgendaCard hass={hass} />
      </div>
      <div className="grid fit:min-h-0 xl:col-span-3"><AcCard hass={hass} /></div>
      <div className="grid grid-rows-[minmax(0,1fr)_auto] gap-4 sm:gap-5 md:col-span-2 fit:min-h-0 xl:gap-4 xl:col-span-5">
        <CameraCard hass={hass} />
        <div className="grid grid-cols-1 gap-4 sm:gap-5 sm:grid-cols-2">
          <ActivityCard hass={hass} />
          <MikrotikCard hass={hass} />
        </div>
      </div>

      <div className="grid md:col-span-2 fit:min-h-0 xl:col-span-7"><LightsCard hass={hass} /></div>
      <div className="grid grid-rows-[minmax(0,1fr)_auto] gap-4 sm:gap-5 md:col-span-2 fit:min-h-0 xl:gap-4 xl:col-span-5">
        <div className="grid grid-cols-2 gap-4 sm:gap-5 fit:min-h-0 fit:gap-4">
          <HumidityCard hass={hass} />
          <PowerCard hass={hass} />
        </div>
        <AirQualityCard />
      </div>
    </div>
  );
}
