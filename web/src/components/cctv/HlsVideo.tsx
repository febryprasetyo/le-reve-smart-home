"use client";

import { useEffect, useRef, useState } from "react";
import { attachHls, canPlayNativeHls } from "./attachHls";

export type HlsVideoProps = {
  src: string;
  playbackRate: number;
  /** Detik media awal. */
  startAt?: number;
  /** Ubah nilainya untuk melompat lagi ke `startAt`, juga bila nilainya sama. */
  seekId?: number;
  label?: string;
  onTime?: (seconds: number) => void;
  onFail?: () => void;
};

export function HlsVideo({ src, playbackRate, startAt = 0, seekId = 0, label, onTime, onFail }: HlsVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  // Posisi media terakhir: lompatan terakhir atau posisi putar.
  const positionRef = useRef(startAt);
  const rateRef = useRef(playbackRate);
  const failRef = useRef(onFail);
  // Sebagian browser mengaku bisa memutar HLS tetapi gagal; setelah itu pakai hls.js.
  const [nativeFailed, setNativeFailed] = useState(false);

  useEffect(() => {
    failRef.current = onFail;
  });

  useEffect(() => {
    positionRef.current = startAt;
    const video = ref.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    video.currentTime = startAt;
    video.play().catch(() => {});
  }, [startAt, seekId]);

  useEffect(() => {
    rateRef.current = playbackRate;
    const video = ref.current;
    if (!video) return;
    // `load()` mengembalikan kecepatan ke defaultPlaybackRate, jadi keduanya diisi.
    video.defaultPlaybackRate = playbackRate;
    video.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const native = !nativeFailed && canPlayNativeHls(video);
    const onMetadata = () => {
      video.currentTime = positionRef.current;
      video.playbackRate = rateRef.current;
    };
    // Sekali per pemasangan: recoverMediaError() memicu loadedmetadata lagi dan tidak boleh memutar ulang.
    video.addEventListener("loadedmetadata", onMetadata, { once: true });
    const detach = attachHls(video, src, {
      native,
      startPosition: positionRef.current,
      onFail: () => (native ? setNativeFailed(true) : failRef.current?.()),
    });
    return () => {
      video.removeEventListener("loadedmetadata", onMetadata);
      detach();
    };
  }, [src, nativeFailed]);

  return (
    <video
      ref={ref}
      controls
      playsInline
      aria-label={label}
      onTimeUpdate={(e) => {
        const video = e.currentTarget;
        // Posisi sebelum data siap (0) bukan posisi yang sebenarnya.
        if (video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
        positionRef.current = video.currentTime;
        onTime?.(video.currentTime);
      }}
      className="aspect-video w-full rounded-2xl bg-black"
    />
  );
}
