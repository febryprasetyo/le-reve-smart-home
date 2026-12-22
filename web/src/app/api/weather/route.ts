import { connection, NextResponse } from "next/server";
import { getPublicConfig } from "@/lib/config-repo";
import { weatherCache, weatherInflight } from "@/lib/runtime-caches";
import {
  isRainCode,
  type AirQuality,
  type DailyForecast,
  type WeatherPayload,
  type WeatherSlot,
} from "@/lib/weather";

const ADM4_PATTERN = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;
const BMKG_URL = process.env.BMKG_API_URL ?? "https://api.bmkg.go.id/publik/prakiraan-cuaca";
const AIR_QUALITY_URL =
  process.env.OPEN_METEO_AQ_URL ?? "https://air-quality-api.open-meteo.com/v1/air-quality";

// BMKG updates forecasts several times daily and rate-limits 60 req/min per IP.
const CACHE_MS = 30 * 60_000;
const TIMEOUT_MS = 10_000;
const USER_AGENT = "LeReve-Dashboard/1.0";

type BmkgSlot = {
  utc_datetime: string;
  local_datetime: string;
  t: number;
  hu: number;
  ws: number;
  wd: string;
  weather: number;
  weather_desc: string;
};

type BmkgResponse = {
  lokasi: {
    desa: string;
    kecamatan: string;
    kotkab: string;
    provinsi: string;
    lat: number;
    lon: number;
  };
  data: { cuaca: BmkgSlot[][] }[];
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

const utcMs = (s: BmkgSlot) => Date.parse(`${s.utc_datetime.replace(" ", "T")}Z`);

function toSlot(s: BmkgSlot): WeatherSlot {
  return {
    local: s.local_datetime,
    temp: s.t,
    humidity: s.hu,
    windKmh: s.ws,
    windDir: s.wd,
    code: s.weather,
    desc: s.weather_desc,
  };
}

function summarize(bmkg: BmkgResponse, now: number) {
  const slots = (bmkg.data[0]?.cuaca ?? []).flat().filter((s) => Number.isFinite(utcMs(s)));
  slots.sort((a, b) => utcMs(a) - utcMs(b));

  let current: BmkgSlot | null = null;
  for (const s of slots) {
    if (!current || Math.abs(utcMs(s) - now) < Math.abs(utcMs(current) - now)) current = s;
  }

  // BMKG slots are 3 hours apart: a slot that started 90 minutes ago is still considered current.
  const rain = slots.find(
    (s) => isRainCode(s.weather) && utcMs(s) >= now - 90 * 60_000 && utcMs(s) <= now + 12 * 3_600_000,
  );

  const byDate = new Map<string, BmkgSlot[]>();
  for (const s of slots) {
    const d = s.local_datetime.slice(0, 10);
    byDate.set(d, [...(byDate.get(d) ?? []), s]);
  }
  const daily: DailyForecast[] = [...byDate.entries()].slice(0, 3).map(([date, day]) => {
    const worst = day.reduce((a, b) => (b.weather > a.weather ? b : a));
    return {
      date,
      min: Math.min(...day.map((s) => s.t)),
      max: Math.max(...day.map((s) => s.t)),
      code: worst.weather,
      desc: worst.weather_desc,
      rain: day.some((s) => isRainCode(s.weather)),
    };
  });

  return { current: current ? toSlot(current) : null, rainAlert: rain ? toSlot(rain) : null, daily };
}

async function fetchAir(lat: number, lon: number, timezone: string): Promise<AirQuality> {
  const url = new URL(AIR_QUALITY_URL);
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("current", "us_aqi,pm2_5,uv_index");
  url.searchParams.set("timezone", timezone);
  const j = await getJson<{
    current: { time: string; us_aqi: number | null; pm2_5: number | null; uv_index: number | null };
  }>(url.toString());
  return { aqi: j.current.us_aqi, pm25: j.current.pm2_5, uv: j.current.uv_index, time: j.current.time };
}

async function build(adm4: string, timezone: string): Promise<WeatherPayload> {
  const now = Date.now();
  const prev = weatherCache.get(adm4)?.data;

  let bmkg: BmkgResponse | null = null;
  try {
    bmkg = await getJson<BmkgResponse>(`${BMKG_URL}?adm4=${encodeURIComponent(adm4)}`);
  } catch {
    bmkg = null;
  }

  const location: WeatherPayload["location"] | undefined = bmkg
    ? (({ desa, kecamatan, kotkab, provinsi, lat, lon }) => ({
        desa,
        kecamatan,
        kotkab,
        provinsi,
        lat,
        lon,
      }))(bmkg.lokasi)
    : prev?.location;

  let air: AirQuality | null = null;
  if (location) {
    try {
      air = await fetchAir(location.lat, location.lon, timezone);
    } catch {
      air = null;
    }
  }

  if (!bmkg && !air) {
    if (prev) return { ...prev, stale: true };
    throw new Error("BMKG dan Open-Meteo tidak bisa dihubungi");
  }

  const summary = bmkg
    ? summarize(bmkg, now)
    : {
        current: prev?.current ?? null,
        rainAlert: prev?.rainAlert ?? null,
        daily: prev?.daily ?? [],
      };

  return {
    location: location!,
    ...summary,
    air: air ?? prev?.air ?? null,
    fetchedAt: new Date(now).toISOString(),
    sources: { bmkg: bmkg ? "ok" : "error", openMeteo: air ? "ok" : "error" },
    stale: false,
  };
}

export async function GET() {
  await connection();

  let adm4 = "32.16.01.2001";
  let timezone = "Asia/Jakarta";
  try {
    const loc = getPublicConfig().location;
    if (loc.bmkgAdm4) adm4 = loc.bmkgAdm4;
    if (loc.timezone) timezone = loc.timezone;
  } catch {
    // Fallback to default Bekasi code if config DB cannot be read yet.
  }

  if (!ADM4_PATTERN.test(adm4)) {
    return NextResponse.json(
      { error: "Kode BMKG adm4 tidak valid, contoh: 32.16.01.2001" },
      { status: 500 },
    );
  }

  const cached = weatherCache.get(adm4);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return NextResponse.json(cached.data);
  }

  let promise = weatherInflight.get(adm4);
  if (!promise) {
    promise = build(adm4, timezone).finally(() => {
      weatherInflight.delete(adm4);
    });
    weatherInflight.set(adm4, promise);
  }

  try {
    const data = await promise;
    if (!data.stale) weatherCache.set(adm4, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal memuat cuaca" },
      { status: 502 },
    );
  }
}
