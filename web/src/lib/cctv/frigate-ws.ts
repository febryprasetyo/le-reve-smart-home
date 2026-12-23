import { buildFrigateAuthHeaders, getValidatedFrigateTarget } from "@/lib/frigate-server";
import type { ControlCmd } from "./control";
import { frigateCommand, mapCameraActivity, type CameraState } from "./frigate-state";

// UI resmi Frigate mengendalikan kamera lewat WebSocket `/ws`; jalur ini tidak butuh broker MQTT.
// Koneksi dibuka per permintaan: jarang dipakai dan tidak meninggalkan soket menggantung.

const TIMEOUT_MS = 2500;

export class FrigateUnreachable extends Error {}

type Message = { topic: string; payload: unknown };
type HeaderSocket = new (url: string, options: { headers: Record<string, string> }) => WebSocket;

/** Kirim `outgoing`, lalu tunggu `pick` mengembalikan nilai; null bila tak ada balasan sampai batas waktu. */
function exchange<T>(outgoing: object, pick: ((m: Message) => T | undefined) | null): Promise<T | null> {
  const target = getValidatedFrigateTarget();
  if (!target) return Promise.reject(new Error("FRIGATE_DISABLED"));

  return new Promise((resolve, reject) => {
    // Opsi `headers` adalah tambahan WebSocket bawaan Node (undici), tidak ada di tipe DOM.
    const Socket = WebSocket as unknown as HeaderSocket;
    const ws = new Socket(`${target.url.replace(/^http/, "ws")}/ws`, { headers: buildFrigateAuthHeaders(target) });
    let opened = false;
    let settled = false;
    const finish = (done: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      done();
      ws.close();
    };
    const lost = () => finish(() => reject(new FrigateUnreachable("Frigate tidak terjangkau")));
    const timer = setTimeout(() => (opened ? finish(() => resolve(null)) : lost()), TIMEOUT_MS);

    ws.addEventListener("open", () => {
      opened = true;
      ws.send(JSON.stringify(outgoing));
      // Tanpa balasan yang ditunggu: close() tetap mengirim antrean lebih dulu.
      if (!pick) finish(() => resolve(null));
    });
    ws.addEventListener("message", (event) => {
      if (!pick || typeof event.data !== "string") return;
      let value: T | undefined;
      try {
        value = pick(JSON.parse(event.data) as Message);
      } catch {
        return;
      }
      if (value !== undefined) finish(() => resolve(value));
    });
    ws.addEventListener("error", lost);
    ws.addEventListener("close", lost);
  });
}

export async function readCameraStates(cameras: string[]): Promise<Record<string, CameraState>> {
  const states = await exchange({ topic: "onConnect", message: "", retain: false }, (m) =>
    m.topic === "camera_activity"
      ? mapCameraActivity(typeof m.payload === "string" ? JSON.parse(m.payload) : m.payload, cameras)
      : undefined,
  );
  if (!states) throw new FrigateUnreachable("Frigate tidak mengirim status kamera");
  return states;
}

/** false bila Frigate tidak mengonfirmasi: biasanya fitur itu dimatikan di file konfigurasinya. */
export async function sendFrigateCommand(cmd: ControlCmd, camera: string): Promise<boolean> {
  const { topic, payload, confirm } = frigateCommand(cmd, camera);
  const message = { topic, payload, retain: false };
  if (!confirm) {
    await exchange(message, null);
    return true;
  }
  return (await exchange(message, (m) => (m.topic === confirm && m.payload === payload ? true : undefined))) === true;
}
