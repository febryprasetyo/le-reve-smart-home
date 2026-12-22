import { connection, NextResponse } from "next/server";
import { isRainCode, type AirQuality, type DailyForecast, type WeatherPayload, type WeatherSlot } from "@/lib/weather";

// Kode wilayah kelurahan/desa (adm4) Kepmendagri. Cari kode Anda di https://data.bmkg.go.id/prakiraan-cuaca/
const ADM4 = process.env.BMKG_ADM4 ?? "32.16.01.2001";
const ADM4_PATTERN = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;
const BMKG_URL = process.env.BMKG_API_URL ?? "https://api.bmkg.go.id/publik/prakiraan-cuaca";
const AIR_QUALITY_URL = process.env.OPEN_METEO_AQ_URL ?? "https://air-quality-api.open-meteo.com/v1/air-quality";

// BMKG memperbarui prakiraan beberapa kali sehari dan membatasi 60 permintaan/menit per IP.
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
  lokasi: { desa: string; kecamatan: string; kotkab: string; provinsi: string; lat: number; lon: number };
  data: { cuaca: BmkgSlot[][] }[];
};

let cache: { at: number; data: WeatherPayload } | null = null;
let inflight: Promise<WeatherPayload> | null = null;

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
  return { local: s.local_datetime, temp: s.t, humidity: s.hu, windKmh: s.ws, windDir: s.wd, code: s.weather, desc: s.weather_desc };
}

function summarize(bmkg: BmkgResponse, now: number) {
  const slots = (bmkg.data[0]?.cuaca ?? []).flat().filter((s) => Number.isFinite(utcMs(s)));
  slots.sort((a, b) => utcMs(a) - utcMs(b));

  let current: BmkgSlot | null = null;
  for (const s of slots) {
    if (!current || Math.abs(utcMs(s) - now) < Math.abs(utcMs(current) - now)) current = s;
  }

  // Slot BMKG berjarak 3 jam: slot yang mulai 90 menit lalu masih dianggap "sekarang".
  const rain = slots.find((s) => isRainCode(s.weather) && utcMs(s) >= now - 90 * 60_000 && utcMs(s) <= now + 12 * 3_600_000);

  const byDate = new Map<string, BmkgSlot[]>();
  for (const s of slots) {
    const d = s.local_datetime.slice(0, 10);
    byDate.set(d, [...(byDate.get(d) ?? []), s]);
  }
  const daily: DailyForecast[] = [...byDate.entries()].slice(0, 3).map(([date, day]) => {
    // Kondisi terburuk hari itu (kode BMKG makin besar makin buruk) agar hujan tidak tersembunyi.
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

async function fetchAir(lat: number, lon: number): Promise<AirQuality> {
  const url = new URL(AIR_QUALITY_URL);
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("current", "us_aqi,pm2_5,uv_index");
  url.searchParams.set("timezone", "Asia/Jakarta");
  const j = await getJson<{ current: { time: string; us_aqi: number | null; pm2_5: number | null; uv_index: number | null } }>(url.toString());
  return { aqi: j.current.us_aqi, pm25: j.current.pm2_5, uv: j.current.uv_index, time: j.current.time };
}

async function build(): Promise<WeatherPayload> {
  const now = Date.now();
  const prev = cache?.data;

  let bmkg: BmkgResponse | null = null;
  try {
    bmkg = await getJson<BmkgResponse>(`${BMKG_URL}?adm4=${ADM4}`);
  } catch {
    bmkg = null;
  }

  const location: WeatherPayload["location"] | undefined = bmkg
    ? (({ desa, kecamatan, kotkab, provinsi, lat, lon }) => ({ desa, kecamatan, kotkab, provinsi, lat, lon }))(bmkg.lokasi)
    : prev?.location;
  let air: AirQuality | null = null;
  if (location) {
    try {
      air = await fetchAir(location.lat, location.lon);
    } catch {
      air = null;
    }
  }

  if (!bmkg && !air) {
    if (prev) return { ...prev, stale: true };
    throw new Error("BMKG dan Open-Meteo tidak bisa dihubungi");
  }

  // Sumber yang gagal memakai nilai cache terakhir supaya kartu tidak kosong.
  const summary = bmkg ? summarize(bmkg, now) : { current: prev?.current ?? null, rainAlert: prev?.rainAlert ?? null, daily: prev?.daily ?? [] };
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

  if (!ADM4_PATTERN.test(ADM4)) {
    return NextResponse.json({ error: "BMKG_ADM4 tidak valid, contoh: 32.16.01.2001" }, { status: 500 });
  }
  if (cache && Date.now() - cache.at < CACHE_MS) return NextResponse.json(cache.data);

  inflight ??= build().finally(() => {
    inflight = null;
  });
  try {
    const data = await inflight;
    if (!data.stale) cache = { at: Date.now(), data };
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Gagal memuat cuaca" }, { status: 502 });
  }
}
