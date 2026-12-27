"use client";

import { useConfig } from "@/hooks/ConfigProvider";
import { homePurifier } from "@/lib/purifier";
import { useHassContext } from "@/hooks/HassProvider";
import { ActivityCard, MikrotikCard } from "./BottomCards";
import { AcCard, CameraCard, LightsCard } from "./DeviceCards";
import { PrayerAgendaCard, WeatherCard } from "./InfoCards";
import { PurifierCard } from "./PurifierCard";
import { AirQualityCard, HumidityCard, PowerCard } from "./StatCards";

export function Dashboard() {
  const hass = useHassContext();
  const { config } = useConfig();
  const modules = config?.modules;

  const showPrayer = modules?.prayer ?? true;
  const showCalendar = modules?.calendar ?? true;
  const showPrayerAgenda = showPrayer || showCalendar;
  const showMikrotik = modules?.mikrotik ?? true;
  const purifier = homePurifier(config?.devices ?? []);
  const purifierCard = purifier?.replacesPower ? purifier.device : null;
  const showPower = !purifierCard && (modules?.power ?? true);
  const showAirQuality = modules?.airQuality ?? true;

  // Setiap sel memakai `grid` agar kartu di dalamnya mengisi penuh tinggi baris tanpa celah kosong.
  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 fit:h-full xl:grid-cols-12 fit:grid-rows-[minmax(0,1.65fr)_minmax(0,1fr)] xl:gap-4">
      <div
        className={`grid gap-4 sm:gap-5 fit:min-h-0 xl:gap-4 xl:col-span-4 ${
          showPrayerAgenda ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-rows-[minmax(0,1fr)]"
        }`}
      >
        <WeatherCard />
        {showPrayerAgenda && <PrayerAgendaCard hass={hass} />}
      </div>

      <div className="grid fit:min-h-0 xl:col-span-3">
        <AcCard hass={hass} />
      </div>

      <div className="grid grid-rows-[minmax(0,1fr)_auto] gap-4 sm:gap-5 md:col-span-2 fit:min-h-0 xl:gap-4 xl:col-span-5">
        <CameraCard hass={hass} />
        <div className={`grid grid-cols-1 gap-4 sm:gap-5 ${showMikrotik ? "sm:grid-cols-2" : ""}`}>
          <ActivityCard hass={hass} />
          {showMikrotik && <MikrotikCard hass={hass} />}
        </div>
      </div>

      <div className="grid md:col-span-2 fit:min-h-0 xl:col-span-7">
        <LightsCard hass={hass} />
      </div>

      {purifierCard ? (
        // Purifier setinggi baris bawah; Kelembapan dan Kualitas Udara bertumpuk di sampingnya.
        <div className="grid gap-4 sm:grid-cols-[4fr_5fr] sm:gap-5 md:col-span-2 fit:min-h-0 xl:col-span-5 xl:gap-4">
          <div
            className={`grid min-w-0 gap-4 sm:gap-5 fit:min-h-0 xl:gap-4 ${
              showAirQuality ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-rows-[minmax(0,1fr)]"
            }`}
          >
            <HumidityCard hass={hass} />
            {showAirQuality && <AirQualityCard hass={hass} stacked />}
          </div>
          <PurifierCard device={purifierCard} hass={hass} home />
        </div>
      ) : (
        <div
          className={`grid gap-4 sm:gap-5 md:col-span-2 fit:min-h-0 xl:gap-4 xl:col-span-5 ${
            showAirQuality ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-rows-[minmax(0,1fr)]"
          }`}
        >
          <div className={`grid gap-4 sm:gap-5 fit:min-h-0 fit:gap-4 ${showPower ? "grid-cols-2" : "grid-cols-1"}`}>
            <HumidityCard hass={hass} />
            {showPower && <PowerCard hass={hass} />}
          </div>
          {showAirQuality && <AirQualityCard hass={hass} />}
        </div>
      )}
    </div>
  );
}
