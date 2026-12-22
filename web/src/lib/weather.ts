// Tipe data gabungan BMKG + Open-Meteo, dipakai bersama oleh API route dan komponen.

export type WeatherSlot = {
  /** Waktu lokal (WIB) dari BMKG, format "YYYY-MM-DD HH:mm:ss". */
  local: string;
  temp: number;
  humidity: number;
  windKmh: number;
  windDir: string;
  /** Kode cuaca BMKG: 0 cerah, 1–2 cerah berawan, 3–4 berawan, 5/10/45 kabut-asap, 60–63/80 hujan, 95/97 petir. */
  code: number;
  desc: string;
};

export type DailyForecast = { date: string; min: number; max: number; code: number; desc: string; rain: boolean };

export type AirQuality = { aqi: number | null; pm25: number | null; uv: number | null; time: string };

export type WeatherPayload = {
  location: { desa: string; kecamatan: string; kotkab: string; provinsi: string; lat: number; lon: number };
  current: WeatherSlot | null;
  /** Slot hujan pertama dalam 12 jam ke depan, untuk peringatan carport & teras. */
  rainAlert: WeatherSlot | null;
  daily: DailyForecast[];
  air: AirQuality | null;
  fetchedAt: string;
  sources: { bmkg: "ok" | "error"; openMeteo: "ok" | "error" };
  /** true jika semua sumber gagal dan data ini sisa cache sebelumnya. */
  stale: boolean;
};

export const isRainCode = (code: number) => code >= 60;

export type WeatherKind = "clear" | "partly" | "cloudy" | "fog" | "rain" | "storm";

export function weatherKind(code: number): WeatherKind {
  if (code >= 95) return "storm";
  if (code >= 60) return "rain";
  if (code === 5 || code === 10 || code === 45) return "fog";
  if (code >= 3) return "cloudy";
  if (code >= 1) return "partly";
  return "clear";
}

/** Jam lokal dari string "YYYY-MM-DD HH:mm:ss" tanpa bergantung zona waktu browser. */
export const localHour = (local: string) => Number(local.slice(11, 13));
