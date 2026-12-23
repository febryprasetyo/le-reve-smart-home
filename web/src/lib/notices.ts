import type { PublicAppConfig } from "./config-schema";
import type { HassEntity } from "./entities";
import type { WeatherSlot } from "./weather";

export type NoticeKind = "error" | "alarm" | "person" | "light" | "power" | "network" | "rain";

export type Notice = {
  /** Menandai satu kejadian, bukan satu perangkat: kejadian berikutnya kembali "belum dibaca". */
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  /** Waktu mulai (ms); null bila sumbernya tidak punya waktu mulai yang pasti. */
  at: number | null;
  href: string;
};

export const LIGHT_ON_HOURS = 6;
/** Sama dengan batas merah di kartu Daya Listrik. */
export const HIGH_LOAD_RATIO = 0.8;

type NoticeConfig = Pick<PublicAppConfig, "devices" | "slots" | "modules" | "energy" | "location">;

const dayKey = (ms: number) => new Date(ms).toLocaleDateString("sv-SE");

/** Notifikasi dari keadaan rumah saat ini. Hilang sendiri setelah keadaannya kembali normal. */
export function deriveNotices(input: {
  config: NoticeConfig;
  states: Record<string, HassEntity>;
  rainAlert: WeatherSlot | null;
  now: number;
}): Notice[] {
  const { config, states, rainAlert, now } = input;
  const { slots, modules } = config;
  const notices: Notice[] = [];
  const slotState = (key: keyof typeof slots) => states[slots[key]?.entityId ?? ""];
  const since = (s: HassEntity) => {
    const ms = Date.parse(s.last_changed);
    return Number.isFinite(ms) ? ms : null;
  };

  const alarm = slotState("security");
  if (modules.security && alarm?.state === "triggered") {
    notices.push({
      id: `alarm-${alarm.last_changed}`,
      kind: "alarm",
      title: "Alarm rumah berbunyi",
      body: "Panel alarm dalam status terpicu",
      at: since(alarm),
      href: "/",
    });
  }

  const person = slotState("person");
  if (person?.state === "on") {
    const area = slots.person?.meta.area;
    notices.push({
      id: `person-${person.last_changed}`,
      kind: "person",
      title: typeof area === "string" && area.trim() ? `Orang terdeteksi di ${area.trim()}` : "Orang terdeteksi",
      body: "Sensor deteksi sedang aktif",
      at: since(person),
      href: "/cctv",
    });
  }

  const router = slotState("mikrotik_ping");
  const network = new Map<string, { name: string; state: HassEntity }>();
  if (modules.mikrotik && router) network.set(router.entity_id, { name: "MikroTik", state: router });
  for (const device of config.devices) {
    const s = states[device.entityId];
    if (!device.enabled || !s) continue;

    if (device.kind === "network" && device.entityId.startsWith("binary_sensor.")) {
      network.set(device.entityId, { name: device.name, state: s });
    }

    if (device.kind === "light" && s.state === "on") {
      const start = since(s);
      const hours = start === null ? 0 : Math.floor((now - start) / 3_600_000);
      if (hours >= LIGHT_ON_HOURS) {
        notices.push({
          id: `light-${device.entityId}-${s.last_changed}`,
          kind: "light",
          title: `Lampu ${device.name.replace(/^lampu\s+/i, "")} menyala ${hours} jam`,
          body: "Belum dimatikan sejak dinyalakan",
          at: start,
          href: "/perangkat",
        });
      }
    }
  }
  for (const [entityId, { name, state }] of network) {
    if (state.state !== "off") continue;
    notices.push({
      id: `network-${entityId}-${state.last_changed}`,
      kind: "network",
      title: `${name} offline`,
      body: "Perangkat jaringan tidak merespons",
      at: since(state),
      href: "/perangkat",
    });
  }

  const watt = Number(slotState("power")?.state);
  const capacity = config.energy.capacityVa;
  if (modules.power && capacity > 0 && watt > capacity * HIGH_LOAD_RATIO) {
    notices.push({
      // Angkanya berubah tiap beberapa detik, jadi cukup satu notifikasi per hari.
      id: `power-${dayKey(now)}`,
      kind: "power",
      title: "Pemakaian listrik tinggi",
      body: `${Math.round(watt).toLocaleString("id-ID")} W, ${Math.round((watt / capacity) * 100)}% dari kapasitas ${capacity.toLocaleString("id-ID")} VA`,
      at: null,
      href: "/energi",
    });
  }

  if (rainAlert) {
    notices.push({
      id: `rain-${rainAlert.local.slice(0, 10)}`,
      kind: "rain",
      title: `Waspada ${rainAlert.desc.toLowerCase()}`,
      body: `Prakiraan BMKG sekitar pukul ${rainAlert.local.slice(11, 16)} · ${config.location.rainAlertArea.trim() || "Area luar"}`,
      at: null,
      href: "/",
    });
  }

  return notices;
}

export function formatAgo(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "Baru saja";
  if (min < 60) return `${min} mnt lalu`;
  if (min < 1440) return `${Math.floor(min / 60)} jam lalu`;
  return `${Math.floor(min / 1440)} hari lalu`;
}
