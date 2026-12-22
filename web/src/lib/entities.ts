// Satu-satunya tempat untuk memetakan entity Home Assistant.
// Ganti ID di bawah sesuai entity di HA Anda (Settings > Devices & Services > Entities).
// Entity yang belum ada (mis. watt meter) cukup dibiarkan: kartunya akan tampil "belum terhubung".

export const ENTITIES = {
  lights: [
    { id: "light.teras", name: "Teras", icon: "home" },
    { id: "light.kamar_utama", name: "Kamar Utama", icon: "bed" },
    { id: "light.kamar_anak", name: "Kamar Anak", icon: "smile" },
  ],
  ac: { id: "climate.ac_kamar_utama", name: "AC Kamar Utama" },
  // [MASA DEPAN] acAnak: { id: "climate.ac_kamar_anak", name: "AC Kamar Anak" },
  // [MASA DEPAN] tv: { id: "media_player.smart_tv", name: "Smart TV" },
  cameras: [
    { id: "camera.carport", name: "Carport" },
  ],
  // Sensor deteksi orang dari Frigate (atau binary_sensor motion biasa)
  person: { id: "binary_sensor.carport_person_occupancy", area: "Carport" },
  humidity: { id: "sensor.humidity_kamar_utama", label: "RH · Kamar Utama" },
  power: { id: "sensor.watt_meter_power", capacityVa: 2200, tariffPerKwh: 1444.7 },
  energyToday: { id: "sensor.energi_hari_ini" },
  security: { id: "alarm_control_panel.rumah" },
  prayer: {
    Subuh: "sensor.fajr_prayer",
    Dzuhur: "sensor.dhuhr_prayer",
    Ashar: "sensor.asr_prayer",
    Maghrib: "sensor.maghrib_prayer",
    Isya: "sensor.isha_prayer",
  },
  calendar: { id: "calendar.keluarga" },
  network: [
    { id: "binary_sensor.ping_frigate", name: "Frigate", icon: "camera" },
    { id: "binary_sensor.ping_mikrotik", name: "MikroTik", icon: "router" },
  ],
  // Sensor kecepatan internet WAN dari MikroTik (ganti sesuai entity HA Anda)
  internetSpeed: {
    download: "sensor.mikrotik_wan_rx_speed",
    upload: "sensor.mikrotik_wan_tx_speed",
  },
  // Jumlah perangkat aktif terhubung ke Wi-Fi MikroTik
  wifiDevices: { id: "sensor.mikrotik_active_hosts" },
} as const;

/** Semua entity yang boleh dibaca/dikendalikan lewat API dashboard. */
export function allEntityIds(): string[] {
  const e = ENTITIES;
  return [
    ...e.lights.map((l) => l.id),
    e.ac.id,
    ...e.cameras.map((c) => c.id),
    e.person.id,
    e.humidity.id,
    e.power.id,
    e.energyToday.id,
    e.security.id,
    ...Object.values(e.prayer),
    e.calendar.id,
    ...e.network.map((n) => n.id),
    e.internetSpeed.download,
    e.internetSpeed.upload,
    e.wifiDevices.id,
  ];
}

export type HassEntity = {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
};

export type StatesPayload = {
  mode: "live" | "unconfigured" | "demo";
  haOnline: boolean;
  states: Record<string, HassEntity>;
};
