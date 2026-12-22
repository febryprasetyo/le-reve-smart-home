/** Data "hari ini" dari API publik: jadwal sholat, tanggal Hijriah, dan hari libur nasional. */

export const PRAYER_NAMES = ["Subuh", "Dzuhur", "Ashar", "Maghrib", "Isya"] as const;
export type PrayerName = (typeof PRAYER_NAMES)[number];

export type Holiday = { date: string; name: string };

export type TodayPayload = {
  /** Tanggal lokal WIB, format YYYY-MM-DD. */
  date: string;
  /** Jam sholat "HH:mm" WIB; null bila semua sumber gagal. */
  prayer: Record<PrayerName, string> | null;
  prayerSource: string | null;
  location: string | null;
  /** Contoh: "13 Rajab 1448 H". */
  hijri: string | null;
  /** Hari libur nasional hari ini s.d. 7 hari ke depan. */
  holidays: Holiday[];
};

export const HIJRI_MONTHS = [
  "Muharram",
  "Safar",
  "Rabiul Awal",
  "Rabiul Akhir",
  "Jumadil Awal",
  "Jumadil Akhir",
  "Rajab",
  "Syakban",
  "Ramadan",
  "Syawal",
  "Zulkaidah",
  "Zulhijah",
];
