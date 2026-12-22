"use client";

import { CalendarDays, PartyPopper, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Moon, MoonStar, Sun } from "lucide-react";
import type { EntitySlotKey } from "@/lib/config-schema";
import { useConfig } from "@/hooks/ConfigProvider";
import { localHour, weatherKind, type WeatherKind } from "@/lib/weather";
import { useWeather } from "@/hooks/useWeather";
import { useToday } from "@/hooks/useToday";
import { PRAYER_NAMES, type PrayerName } from "@/lib/today";
import { fmtDate, fmtDateShort, fmtDuration, fmtTime, greeting, useNow } from "@/lib/format";
import type { Hass } from "@/hooks/useHass";
import { CardTitle, Glass, Unavailable } from "./ui";

const PRAYER_SLOT_MAP: Record<PrayerName, EntitySlotKey> = {
  Subuh: "prayer_subuh",
  Dzuhur: "prayer_dzuhur",
  Ashar: "prayer_ashar",
  Maghrib: "prayer_maghrib",
  Isya: "prayer_isya",
};

function partOfDay(h: number): string {
  if (h < 11) return "Pagi";
  if (h < 15) return "Siang";
  if (h < 18) return "Sore";
  return "Malam";
}

/** Ikon segitiga peringatan kuning hangat dengan tanda seru gelap. */
function WarningTriangleIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        d="M10.42 3.86 2.38 17.8c-.7 1.21.17 2.7 1.58 2.7h16.08c1.4 0 2.28-1.49 1.58-2.7L13.58 3.86c-.7-1.22-2.46-1.22-3.16 0Z"
        fill="#b08a4a"
      />
      <rect x="11.15" y="9" width="1.7" height="5.4" rx="0.85" fill="#fffbeb" />
      <circle cx="12" cy="16.85" r="1.05" fill="#fffbeb" />
    </svg>
  );
}

/** Ikon cerah berawan hangat: matahari madu di belakang awan putih bersih bergaris charcoal lembut. */
function PartlyCloudyIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 108 88" className={className} aria-hidden>
      <defs>
        <radialGradient id="sunGlow" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#b08a4a" />
        </radialGradient>
      </defs>
      <g stroke="#b08a4a" strokeWidth="4.6" strokeLinecap="round">
        <line x1="64" y1="6" x2="64" y2="14.5" />
        <line x1="84.5" y1="14.5" x2="78.5" y2="20.5" />
        <line x1="93" y1="35" x2="84.5" y2="35" />
        <line x1="84.5" y1="55.5" x2="78.5" y2="49.5" />
        <line x1="43.5" y1="14.5" x2="49.5" y2="20.5" />
        <line x1="35" y1="35" x2="43.5" y2="35" />
      </g>
      <circle cx="64" cy="35" r="15.5" fill="url(#sunGlow)" />
      <path
        d="M27 78 h46.5 a13.5 13.5 0 0 0 1.2 -26.95 a19.5 19.5 0 0 0 -37.2 -4.85 a15.5 15.5 0 0 0 -10.5 31.8 Z"
        fill="#ffffff"
        stroke="#44403c"
        strokeWidth="4.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const KIND_ICON: Record<WeatherKind, typeof Sun> = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  rain: CloudRain,
  storm: CloudLightning,
};

function dayLabel(date: string, index: number): string {
  if (index === 0) return "Hari ini";
  if (index === 1) return "Besok";
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString("id-ID", { weekday: "short", timeZone: "Asia/Jakarta" });
}

export function WeatherCard() {
  const { config } = useConfig();
  const { data, error } = useWeather();
  const now = useNow(60_000);
  const c = data?.current;
  const rainAlertArea = config?.location.rainAlertArea?.trim() || "Area luar";

  if (!data || !c) {
    return (
      <Glass className="liquid-glass weather-bg">
        <CardTitle>Cuaca (BMKG)</CardTitle>
        <Unavailable text={error ? `Cuaca tidak tersedia: ${error}` : "Memuat cuaca BMKG..."} />
      </Glass>
    );
  }

  const kind = weatherKind(c.code);
  const night = localHour(c.local) >= 18 || localHour(c.local) < 6;
  const Icon = kind === "clear" && night ? Moon : KIND_ICON[kind];
  const alert = data.rainAlert;
  const alertDay = alert && alert.local.slice(0, 10) !== c.local.slice(0, 10) ? "Besok " : "";

  return (
    <Glass className="liquid-glass weather-bg relative flex flex-col overflow-hidden p-6 xl:p-5">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[url('/bekasi-khi-japandi.jpg')] bg-cover bg-right bg-no-repeat"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(249,244,236,0.95)_0%,rgba(249,244,236,0.88)_48%,rgba(249,244,236,0.5)_74%,rgba(249,244,236,0.2)_100%)] dark:bg-[linear-gradient(90deg,rgba(26,22,18,0.94)_0%,rgba(26,22,18,0.8)_44%,rgba(26,22,18,0.3)_72%,rgba(26,22,18,0.1)_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,252,246,0.3)_0%,transparent_45%,rgba(243,235,223,0.75)_100%)] dark:bg-[linear-gradient(180deg,rgba(0,0,0,0.1)_0%,transparent_48%,rgba(20,17,14,0.6)_100%)]"
      />

      <header className="relative z-10 flex items-center gap-2">
        <h2
          className="truncate text-[17px] font-semibold tracking-[-0.015em] text-ink"
          title={`${data.location.desa}, ${data.location.kecamatan}, ${data.location.kotkab}`}
        >
          {data.location.kecamatan} (BMKG)
        </h2>
        <span className="ml-auto shrink-0 text-[13px] font-normal tabular-nums text-ink-soft">
          {data.stale ? "Data lama · " : ""}Update {now ? fmtTime(new Date(data.fetchedAt)) : "--:--"}
        </span>
      </header>

      <div className="relative z-10 mt-5 flex items-center gap-6 pl-0.5 xl:mt-2 fit:mt-1">
        {kind === "partly" && !night ? (
          <PartlyCloudyIcon className="w-[100px] shrink-0 sm:w-[106px] xl:w-[88px]" />
        ) : (
          <Icon className="size-24 shrink-0 text-amber-600" strokeWidth={1.5} aria-hidden />
        )}
        <div>
          <p className="flex items-start font-semibold leading-[0.95] tracking-[-0.03em] tabular-nums text-ink">
            <span className="text-[68px] sm:text-[74px] xl:text-[62px]">{Math.round(c.temp)}</span>
            <span className="ml-0.5 mt-1 text-[32px] font-normal leading-none tracking-[-0.02em] text-ink-soft sm:text-[36px]">°C</span>
          </p>
          <p className="mt-2.5 text-[17px] font-semibold xl:mt-1.5 leading-snug tracking-[-0.01em] text-ink">{c.desc}</p>
        </div>
      </div>

      <p className="relative z-10 mt-5 flex flex-wrap items-center gap-x-3 xl:mt-3 fit:mt-2 gap-y-1 pl-6 text-[14.5px] leading-none text-ink-soft">
        <span>
          Kelembapan <strong className="font-semibold tabular-nums text-ink">{c.humidity}%</strong>
        </span>
        <span className="h-3.5 w-px bg-stone-900/20" aria-hidden />
        <span>
          Angin <strong className="font-semibold tabular-nums text-ink">{Math.round(c.windKmh)} km/j</strong>
        </span>
      </p>

      {/* Peringatan hanya muncul bila ada potensi hujan; prakiraan 3 hari didorong ke dasar kartu. */}
      <div className="flex-1" aria-hidden />
      {alert && (
        <p
          role="status"
          className="relative z-10 mt-4 fit:mt-2 flex w-fit max-w-full items-center gap-2.5 rounded-full border border-amber-600/35 bg-amber-50/95 px-4 py-2 text-[14px] font-semibold leading-snug text-amber-900 shadow-xs"
        >
          <WarningTriangleIcon className="size-5 shrink-0" />
          <span className="truncate">
            Waspada {alert.desc} {alertDay}
            {partOfDay(localHour(alert.local))} ({rainAlertArea})
          </span>
        </p>
      )}
      <ul className="relative z-10 mt-3 fit:mt-2 grid grid-cols-3 gap-2" aria-label="Prakiraan 3 hari">
        {data.daily.map((d, i) => {
          const DayIcon = KIND_ICON[weatherKind(d.code)];
          return (
            <li
              key={d.date}
              className="rounded-2xl border border-stone-900/10 bg-white/75 px-3 py-2 shadow-xs fit:py-1.5"
              title={d.desc}
            >
              <p className="text-xs font-medium text-ink-soft">{dayLabel(d.date, i)}</p>
              <p className="mt-1 flex items-center gap-1.5">
                <DayIcon className={`size-5 shrink-0 ${d.rain ? "text-sky-700" : "text-amber-600"}`} aria-hidden />
                <span className="text-sm font-semibold tabular-nums text-ink">{Math.round(d.max)}°</span>
                <span className="text-xs tabular-nums text-ink-muted">{Math.round(d.min)}°</span>
              </p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted fit:hidden">{d.desc}</p>
            </li>
          );
        })}
      </ul>
    </Glass>
  );
}

/** "Libur hari ini", "Libur besok", atau "Libur Jum, 25 Des". */
function holidayLabel(date: string, todayDate: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(todayDate)) / 86_400_000);
  if (days <= 0) return "Libur hari ini";
  if (days === 1) return "Libur besok";
  const d = new Date(`${date}T00:00:00+07:00`);
  return `Libur ${d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" })}`;
}

export function PrayerAgendaCard({ hass }: { hass: Hass }) {
  const { config } = useConfig();
  const now = useNow();
  const today = useToday();

  const showPrayer = config?.modules.prayer ?? true;
  const showCalendar = config?.modules.calendar ?? true;

  // Utama: jadwal Kemenag dari API publik. Cadangan: sensor sholat dari config.slots.
  const times = showPrayer
    ? (today?.prayer
        ? PRAYER_NAMES.map((name) => ({ name, at: new Date(`${today.date}T${today.prayer![name]}:00+07:00`) }))
        : PRAYER_NAMES.map((name) => {
            const slotId = config?.slots[PRAYER_SLOT_MAP[name]]?.entityId;
            return {
              name,
              at: slotId && hass.states[slotId] ? new Date(hass.states[slotId].state) : null,
            };
          })
      ).filter((p): p is { name: PrayerName; at: Date } => p.at !== null && !Number.isNaN(p.at.getTime()))
    : [];

  const holiday = today?.holidays[0];

  // Jika semua waktu hari ini sudah lewat, tampilkan Subuh besok.
  let next = now ? times.find((p) => p.at > now) : undefined;
  if (now && !next && times[0]) next = { name: times[0].name, at: new Date(times[0].at.getTime() + 86_400_000) };

  const calendarId = config?.slots.calendar?.entityId;
  const cal = showCalendar && calendarId ? hass.states[calendarId] : undefined;
  const ca = cal?.attributes as { message?: string; start_time?: string; end_time?: string } | undefined;
  // Entitas kalender HA menyimpan acara berjalan/berikutnya; acara yang sudah selesai tidak ditampilkan.
  const agendaEnd = ca?.end_time ? new Date(ca.end_time) : null;
  const agendaStart = ca?.start_time ? new Date(ca.start_time) : null;
  const agenda = ca?.message && !(now && agendaEnd && agendaEnd < now) ? ca : undefined;

  return (
    <Glass className="max-md:order-first">
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-4 sm:gap-5">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink">{now ? greeting(now) : "Selamat datang"}</h2>
          <p className="mt-1.5 text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink sm:text-[44px] fit:text-[42px]">
            {now ? fmtTime(now) : "--:--"}
          </p>
          <p className="mt-1.5 truncate text-xs text-ink-muted sm:text-[13px]">
            {now ? (
              <>
                <span className="lg:hidden">{fmtDateShort(now)} {now.getFullYear()}</span>
                <span className="hidden lg:inline">{fmtDate(now)}</span>
              </>
            ) : (
              "Memuat tanggal..."
            )}
          </p>
          {showPrayer && today?.hijri && <p className="mt-0.5 truncate text-xs text-ink-muted">{today.hijri}</p>}
        </div>
        <div className="min-w-0 space-y-3 border-l border-stone-900/10 pl-4 sm:pl-5">
          {showPrayer && (
            <div className="flex items-start gap-3">
              <MoonStar className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
              <div className="min-w-0">
                {next && now ? (
                  <>
                    <p className="truncate text-sm font-semibold leading-tight text-ink tabular-nums">
                      {next.name} {fmtTime(next.at)}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">{fmtDuration(next.at.getTime() - now.getTime())} lagi</p>
                  </>
                ) : (
                  <Unavailable text={times.length ? "Memuat..." : "Sensor sholat belum ada"} />
                )}
              </div>
            </div>
          )}

          {showCalendar && (
            <div className="flex items-start gap-3">
              <CalendarDays className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
              <div className="min-w-0">
                {agenda ? (
                  <>
                    <p className="truncate text-sm font-semibold leading-tight text-ink" title={agenda.message}>
                      {agenda.message}
                    </p>
                    {agendaStart && agendaEnd && now && (
                      <p
                        className={`mt-0.5 text-xs tabular-nums ${agendaStart <= now ? "font-semibold text-amber-700 dark:text-amber-500" : "text-ink-muted"}`}
                      >
                        {agendaStart <= now ? "Berlangsung · " : ""}
                        {fmtTime(agendaStart)} - {fmtTime(agendaEnd)}
                      </p>
                    )}
                  </>
                ) : (
                  <Unavailable text={calendarId ? "Agenda hari ini selesai" : "Kalender belum diatur"} />
                )}
              </div>
            </div>
          )}

          {holiday && today && (
            <div className="flex items-start gap-3">
              <PartyPopper className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight text-ink" title={holiday.name}>
                  {holiday.name}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">{holidayLabel(holiday.date, today.date)}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Glass>
  );
}
