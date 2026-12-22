// Urutan perintah PTZ saat tombol ditahan. Prioritasnya: kamera tidak boleh terus bergerak.

export const REQUEST_TIMEOUT_MS = 3000;
export const MAX_HOLD_MS = 15_000;
export const TAP_MS = 400;

export type PtzStep = { action: "move" | "zoom" | "preset" | "stop"; argument?: string };
/** Mengembalikan pesan galat, atau null bila diterima. */
export type PtzSend = (step: PtzStep, signal: AbortSignal) => Promise<string | null>;

export type PtzHold = ReturnType<typeof createPtzHold>;

export function createPtzHold(send: PtzSend, onError: (error: string | null) => void) {
  let queue: Promise<void> = Promise.resolve();
  let held = false;
  // True sejak tombol ditekan sampai stop benar-benar dikirim.
  let moving = false;
  let holdId = 0;
  let maxTimer: ReturnType<typeof setTimeout> | undefined;

  /** Kirim satu perintah. Selalu selesai dalam batas waktu supaya antrean tidak macet. */
  const dispatch = (step: PtzStep): Promise<void> => {
    if (step.action === "stop") moving = held;
    else if (step.action !== "preset") moving = true;

    const controller = new AbortController();
    return new Promise((resolve) => {
      const finish = (error: string | null) => {
        clearTimeout(timer);
        if (error) onError(error);
        resolve();
      };
      const timer = setTimeout(() => {
        // Stop tidak dibatalkan: biarkan tetap berusaha sampai, antrean saja yang maju.
        if (step.action !== "stop") controller.abort();
        finish("Kamera tidak menjawab");
      }, REQUEST_TIMEOUT_MS);
      send(step, controller.signal).then(finish, () => finish("Perintah gagal dikirim"));
    });
  };

  const enqueue = (step: PtzStep) => {
    queue = queue.then(() => dispatch(step));
  };

  const release = () => {
    if (!held) return;
    held = false;
    clearTimeout(maxTimer);
    enqueue({ action: "stop" });
  };

  const press = (action: "move" | "zoom", argument: string) => {
    if (held) return;
    held = true;
    moving = true;
    holdId += 1;
    onError(null);
    enqueue({ action, argument });
    maxTimer = setTimeout(release, MAX_HOLD_MS);
  };

  return {
    press,
    release,
    /** Aktivasi tanpa "lepas" (pembaca layar): gerak singkat. */
    tap(action: "move" | "zoom", argument: string) {
      if (held) return;
      press(action, argument);
      const id = holdId;
      setTimeout(() => {
        if (id === holdId) release();
      }, TAP_MS);
    },
    preset(name: string) {
      onError(null);
      enqueue({ action: "preset", argument: name });
    },
    /** Halaman disembunyikan atau ditutup: antrean mungkin tidak sempat jalan, kirim stop langsung. */
    unload() {
      if (!moving) return;
      release();
      send({ action: "stop" }, new AbortController().signal).catch(() => {});
    },
  };
}
