import { connection, NextResponse } from "next/server";
import { HIJRI_MONTHS, PRAYER_NAMES, type Holiday, type PrayerName, type TodayPayload } from "@/lib/today";

// Jadwal resmi Kemenag per kab/kota lewat MyQuran. Cari ID: https://api.myquran.com/v2/sholat/kota/cari/<nama>
const CITY_ID = process.env.PRAYER_CITY_ID ?? "1203"; // KAB. BEKASI
const CITY_ID_PATTERN = /^\d{3,5}$/;
// Cadangan Aladhan memakai titik pusat wilayah (bukan alamat rumah); metode 20 = Kemenag RI.
const FALLBACK_LAT = Number(process.env.PRAYER_FALLBACK_LAT ?? "-6.24");
const FALLBACK_LON = Number(process.env.PRAYER_FALLBACK_LON ?? "107.12");

const TIMEOUT_MS = 10_000;
const RETRY_AFTER_FAIL_MS = 5 * 60_000;
const USER_AGENT = "LeReve-Dashboard/1.0";
const HOLIDAY_WINDOW_DAYS = 7;

let cache: { date: string; at: number; data: TodayPayload; complete: boolean } | null = null;
let inflight: Promise<TodayPayload> | null = null;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

/** Tanggal WIB sebagai YYYY-MM-DD, tidak bergantung zona waktu server. */
function wibDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

const HHMM = /^\d{2}:\d{2}/;
function pickTimes(src: Record<string, string>, keys: Record<PrayerName, string>): Record<PrayerName, string> {
  const out = {} as Record<PrayerName, string>;
  for (const name of PRAYER_NAMES) {
    const v = src[keys[name]];
    if (typeof v !== "string" || !HHMM.test(v)) throw new Error(`jam ${name} tidak valid`);
    out[name] = v.slice(0, 5);
  }
  return out;
}

type MyQuranResponse = { status: boolean; data?: { lokasi: string; jadwal: Record<string, string> } };
async function fromMyQuran(date: string) {
  if (!CITY_ID_PATTERN.test(CITY_ID)) throw new Error("PRAYER_CITY_ID tidak valid");
  const body = await getJson<MyQuranResponse>(`https://api.myquran.com/v2/sholat/jadwal/${CITY_ID}/${date}`);
  if (!body.status || !body.data) throw new Error("MyQuran tanpa data");
  const prayer = pickTimes(body.data.jadwal, { Subuh: "subuh", Dzuhur: "dzuhur", Ashar: "ashar", Maghrib: "maghrib", Isya: "isya" });
  return { prayer, source: "Kemenag RI (MyQuran)", location: body.data.lokasi };
}

type AladhanTimings = { data: { timings: Record<string, string> } };
async function fromAladhan(date: string) {
  const [y, m, d] = date.split("-");
  const body = await getJson<AladhanTimings>(
    `https://api.aladhan.com/v1/timings/${d}-${m}-${y}?latitude=${FALLBACK_LAT}&longitude=${FALLBACK_LON}&method=20`,
  );
  const prayer = pickTimes(body.data.timings, { Subuh: "Fajr", Dzuhur: "Dhuhr", Ashar: "Asr", Maghrib: "Maghrib", Isya: "Isha" });
  return { prayer, source: "Aladhan (metode Kemenag)", location: null };
}

type AladhanHijri = { data: { hijri: { day: string; month: { number: number }; year: string } } };
async function hijriDate(date: string): Promise<string> {
  const [y, m, d] = date.split("-");
  const { hijri } = (await getJson<AladhanHijri>(`https://api.aladhan.com/v1/gToH/${d}-${m}-${y}`)).data;
  const month = HIJRI_MONTHS[hijri.month.number - 1];
  if (!month) throw new Error("bulan Hijriah tidak valid");
  return `${Number(hijri.day)} ${month} ${hijri.year} H`;
}

type NagerHoliday = { date: string; localName: string };
async function upcomingHolidays(today: string): Promise<Holiday[]> {
  const last = wibDate(HOLIDAY_WINDOW_DAYS);
  const years = [...new Set([today.slice(0, 4), last.slice(0, 4)])];
  const lists = await Promise.all(
    years.map((y) => getJson<NagerHoliday[]>(`https://date.nager.at/api/v3/PublicHolidays/${y}/ID`)),
  );
  return lists
    .flat()
    .filter((h) => h.date >= today && h.date <= last)
    .map((h) => ({ date: h.date, name: h.localName }));
}

async function build(date: string): Promise<{ data: TodayPayload; complete: boolean }> {
  const [prayerRes, hijriRes, holidayRes] = await Promise.allSettled([
    fromMyQuran(date).catch(() => fromAladhan(date)),
    hijriDate(date),
    upcomingHolidays(date),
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
  const date = wibDate();

  // Data berganti per hari; bila ada sumber yang gagal, coba lagi setelah beberapa menit.
  const fresh =
    cache && cache.date === date && (cache.complete || Date.now() - cache.at < RETRY_AFTER_FAIL_MS);
  if (fresh && cache) return NextResponse.json(cache.data);

  inflight ??= build(date)
    .then(({ data, complete }) => {
      cache = { date, at: Date.now(), data, complete };
      return data;
    })
    .finally(() => {
      inflight = null;
    });

  return NextResponse.json(await inflight);
}
