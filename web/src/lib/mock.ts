import { ENTITIES, type HassEntity } from "./entities";

// Data contoh untuk mode demo (saat HA_URL / HA_TOKEN belum diisi).
/** Jam bulat berikutnya + n jam, agar agenda contoh selalu terlihat sebagai "berikutnya". */
function inHours(n: number): string {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + n);
  return d.toISOString();
}

function at(h: number, m: number): string {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

function ent(id: string, state: string, attributes: Record<string, unknown> = {}, minutesAgo = 5): HassEntity {
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  };
}

export function mockStates(): Record<string, HassEntity> {
  const e = ENTITIES;
  const jitter = Math.round(Math.sin(Date.now() / 20_000) * 40);
  const list: HassEntity[] = [
    ent("light.teras", "on", { brightness: 204 }),
    ent("light.kamar_utama", "off", { brightness: 0 }),
    ent("light.kamar_anak", "off", { brightness: 0 }),
    ent(e.ac.id, "cool", {
      temperature: 24,
      current_temperature: 24.5,
      fan_mode: "medium",
      fan_modes: ["auto", "low", "medium", "high"],
      min_temp: 15,
      max_temp: 32,
      hvac_modes: ["off", "cool", "dry", "fan_only", "auto"],
    }),
    ent("camera.carport", "idle", { friendly_name: "Carport" }),
    ent(e.person.id, "off", { confidence: 0.92 }, 22),
    ent(e.humidity.id, (62 + Math.round(Math.sin(Date.now() / 30_000) * 2)).toString(), { unit_of_measurement: "%" }),
    ent(e.power.id, (450 + jitter).toString(), { unit_of_measurement: "W" }),
    ent(e.energyToday.id, "4.2", { unit_of_measurement: "kWh" }),
    ent(e.security.id, "armed_home"),
    ent(e.prayer.Subuh, at(4, 13)),
    ent(e.prayer.Dzuhur, at(11, 53)),
    ent(e.prayer.Ashar, at(15, 17)),
    ent(e.prayer.Maghrib, at(18, 9)),
    ent(e.prayer.Isya, at(19, 24)),
    ent(e.calendar.id, "off", { message: "Rapat Proyek", start_time: inHours(1), end_time: inHours(2) }),
    ent("binary_sensor.ping_frigate", "on"),
    ent("binary_sensor.ping_mikrotik", "on"),
    ent(e.internetSpeed.download, (42.6 + Math.sin(Date.now() / 15_000) * 6.4).toFixed(1), { unit_of_measurement: "Mbps" }),
    ent(e.internetSpeed.upload, (14.2 + Math.cos(Date.now() / 18_000) * 2.8).toFixed(1), { unit_of_measurement: "Mbps" }),
    ent(e.wifiDevices.id, "9", { unit_of_measurement: "perangkat" }),
  ];
  return Object.fromEntries(list.map((x) => [x.entity_id, x]));
}
