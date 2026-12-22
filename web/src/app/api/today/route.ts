import { connection, NextResponse } from "next/server";
import { getPublicConfig } from "@/lib/config-repo";
import { todayCache, todayInflight } from "@/lib/runtime-caches";
import {
  HIJRI_MONTHS,
  PRAYER_NAMES,
  type Holiday,
  type PrayerName,
  type TodayPayload,
} from "@/lib/today";

const CITY_ID_PATTERN = /^\d{1,10}$/;
const TIMEOUT_MS = 10_000;
const RETRY_AFTER_FAIL_MS = 5 * 60_000;
const USER_AGENT = "LeReve-Dashboard/1.0";
const HOLIDAY_WINDOW_DAYS = 7;

interface TodayLocation {
  cityId: string;
  fallbackLat: number;
  fallbackLon: number;
  timezone: string;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

function localDate(timezone: string, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
  }
}

const HHMM = /^\d{2}:\d{2}/;
function pickTimes(
  src: Record<string, string>,
  keys: Record<PrayerName, string>,
): Record<PrayerName, string> {
  const out = {} as Record<PrayerName, string>;
  for (const name of PRAYER_NAMES) {
    const v = src[keys[name]];
    if (typeof v !== "string" || !HHMM.test(v)) throw new Error(`jam ${name} tidak valid`);
    out[name] = v.slice(0, 5);
  }
  return out;
}

type MyQuranResponse = {
  status: boolean;
  data?: { lokasi: string; jadwal: Record<string, string> };
};
async function fromMyQuran(date: string, cityId: string) {
  if (!CITY_ID_PATTERN.test(cityId)) throw new Error("ID kota sholat tidak valid");
  const body = await getJson<MyQuranResponse>(
    `https://api.myquran.com/v2/sholat/jadwal/${encodeURIComponent(cityId)}/${date}`,
  );
  if (!body.status || !body.data) throw new Error("MyQuran tanpa data");
  const prayer = pickTimes(body.data.jadwal, {
    Subuh: "subuh",
    Dzuhur: "dzuhur",
    Ashar: "ashar",
    Maghrib: "maghrib",
    Isya: "isya",
  });
  return { prayer, source: "Kemenag RI (MyQuran)", location: body.data.lokasi };
}

type AladhanTimings = { data: { timings: Record<string, string> } };
async function fromAladhan(date: string, lat: number, lon: number) {
  const [y, m, d] = date.split("-");
  const body = await getJson<AladhanTimings>(
    `https://api.aladhan.com/v1/timings/${d}-${m}-${y}?latitude=${lat}&longitude=${lon}&method=20`,
  );
  const prayer = pickTimes(body.data.timings, {
    Subuh: "Fajr",
    Dzuhur: "Dhuhr",
    Ashar: "Asr",
    Maghrib: "Maghrib",
    Isya: "Isha",
  });
  return { prayer, source: "Aladhan (metode Kemenag)", location: null };
}

type AladhanHijri = {
  data: { hijri: { day: string; month: { number: number }; year: string } };
};
async function hijriDate(date: string): Promise<string> {
  const [y, m, d] = date.split("-");
  const { hijri } = (await getJson<AladhanHijri>(`https://api.aladhan.com/v1/gToH/${d}-${m}-${y}`)).data;
  const month = HIJRI_MONTHS[hijri.month.number - 1];
  if (!month) throw new Error("bulan Hijriah tidak valid");
  return `${Number(hijri.day)} ${month} ${hijri.year} H`;
}

type NagerHoliday = { date: string; localName: string };
async function upcomingHolidays(today: string, timezone: string): Promise<Holiday[]> {
  const last = localDate(timezone, HOLIDAY_WINDOW_DAYS);
  const years = [...new Set([today.slice(0, 4), last.slice(0, 4)])];
  const lists = await Promise.all(
    years.map((y) => getJson<NagerHoliday[]>(`https://date.nager.at/api/v3/PublicHolidays/${y}/ID`)),
  );
  return lists
    .flat()
    .filter((h) => h.date >= today && h.date <= last)
    .map((h) => ({ date: h.date, name: h.localName }));
}

async function build(
  date: string,
  loc: TodayLocation,
): Promise<{ data: TodayPayload; complete: boolean }> {
  const [prayerRes, hijriRes, holidayRes] = await Promise.allSettled([
    fromMyQuran(date, loc.cityId).catch(() => fromAladhan(date, loc.fallbackLat, loc.fallbackLon)),
    hijriDate(date),
    upcomingHolidays(date, loc.timezone),
  ]);
  const prayer = prayerRes.status === "fulfilled" ? prayerRes.value : null;
  const data: TodayPayload = {
    date,
    prayer: prayer?.prayer ?? null,
    prayerSource: prayer?.source ?? null,
    location: prayer?.location ?? null,
    hijri: hijriRes.status === "fulfilled" ? hijriRes.value : null,
    holidays: holidayRes.status === "fulfilled" ? holidayRes.value : [],
  };
  const complete = [prayerRes, hijriRes, holidayRes].every((r) => r.status === "fulfilled");
  return { data, complete };
}

export async function GET() {
  await connection();

  let loc: TodayLocation = {
    cityId: "1203",
    fallbackLat: -6.24,
    fallbackLon: 107.12,
    timezone: "Asia/Jakarta",
  };
  try {
    const cfg = getPublicConfig().location;
    loc = {
      cityId: cfg.prayerCityId || loc.cityId,
      fallbackLat: Number.isFinite(cfg.fallbackLat) ? cfg.fallbackLat : loc.fallbackLat,
      fallbackLon: Number.isFinite(cfg.fallbackLon) ? cfg.fallbackLon : loc.fallbackLon,
      timezone: cfg.timezone || loc.timezone,
    };
  } catch {
    // Fallback to default Bekasi coordinates if config DB cannot be read yet.
  }

  const date = localDate(loc.timezone);
  const cacheKey = `${date}:${loc.cityId}`;
  const cached = todayCache.get(cacheKey);
  const fresh =
    cached && (cached.complete || Date.now() - cached.at < RETRY_AFTER_FAIL_MS);
  if (fresh && cached) {
    return NextResponse.json(cached.data);
  }

  let promise = todayInflight.get(cacheKey);
  if (!promise) {
    promise = build(date, loc)
      .then(({ data, complete }) => {
        todayCache.set(cacheKey, { date, cityId: loc.cityId, at: Date.now(), data, complete });
        return data;
      })
      .finally(() => {
        todayInflight.delete(cacheKey);
      });
    todayInflight.set(cacheKey, promise);
  }

  return NextResponse.json(await promise);
}
