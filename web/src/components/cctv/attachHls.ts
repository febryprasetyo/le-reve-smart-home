// Pemasangan HLS ke elemen video, dipakai player live dan playback. Hanya untuk browser.

export const canPlayNativeHls = (video: HTMLVideoElement) =>
  video.canPlayType("application/vnd.apple.mpegurl") !== "";

type Options = {
  /** true: pakai HLS bawaan browser; selain itu hls.js. */
  native: boolean;
  onFail: () => void;
  /** Detik awal untuk hls.js; HLS bawaan diatur pemanggil lewat `currentTime`. */
  startPosition?: number;
};

/** Memasang sumber HLS dan mulai memutar. Mengembalikan pembersih. */
export function attachHls(video: HTMLVideoElement, url: string, { native, onFail, startPosition = -1 }: Options): () => void {
  let closed = false;
  let destroy = () => {};

  if (native) {
    video.addEventListener("error", onFail);
    video.src = url;
    video.play().catch(() => {});
    destroy = () => video.removeEventListener("error", onFail);
  } else {
    import("hls.js")
      .then(({ default: Hls }) => {
        if (closed) return;
        if (!Hls.isSupported()) return onFail();
        const hls = new Hls({ startPosition });
        let recovered = false;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          // Galat media sering sementara; coba pulihkan sekali sebelum menyerah.
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
            recovered = true;
            hls.recoverMediaError();
            return;
          }
          onFail();
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        video.play().catch(() => {});
        destroy = () => hls.destroy();
      })
      .catch(() => {
        if (!closed) onFail();
      });
  }

  return () => {
    closed = true;
    destroy();
    video.removeAttribute("src");
    video.load();
  };
}
