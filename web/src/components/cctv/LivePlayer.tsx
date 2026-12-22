"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Clock, Maximize, Mic, VideoOff, Volume2, VolumeX } from "lucide-react";
import { canTalk, chooseLiveTransport, snapshotFileName, type LiveTransport } from "@/lib/cctv/live";
import type { CctvCamera, CctvMode } from "@/lib/cctv/types";
import { fmtTime, useNow } from "@/lib/format";

const WEBRTC_TIMEOUT_MS = 5_000;
const HLS_TIMEOUT_MS = 15_000;
const ICE_TIMEOUT_MS = 2_000;
const SNAPSHOT_INTERVAL_MS = 2_000;
const RETRY_AFTER_MS = 60_000;

export type LivePlayerProps = {
  camera: CctvCamera & { audio: boolean; online: boolean };
  mode: CctvMode;
  remote: boolean;
  compact?: boolean;
};

type Capabilities = { canWebRTC: boolean; canNativeHls: boolean; secureContext: boolean };

let capabilities: Capabilities | null = null;

function readCapabilities(): Capabilities {
  capabilities ??= {
    canWebRTC: typeof RTCPeerConnection !== "undefined",
    canNativeHls: document.createElement("video").canPlayType("application/vnd.apple.mpegurl") !== "",
    secureContext: window.isSecureContext,
  };
  return capabilities;
}

const subscribeNever = () => () => {};
const serverCapabilities = () => null;

function snapshotUrl(camera: CctvCamera, mode: CctvMode): string {
  if (mode === "demo") return "/demo-carport.png";
  return mode === "frigate" && camera.frigate
    ? `/api/cctv/frigate/api/${encodeURIComponent(camera.frigate)}/latest.jpg`
    : `/api/camera/${encodeURIComponent(camera.entityId)}?mode=snapshot`;
}

const withTick = (url: string, tick: number) => `${url}${url.includes("?") ? "&" : "?"}t=${tick}`;

function waitForIce(pc: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = () => pc.iceGatheringState === "complete" && done();
    const timer = setTimeout(done, ICE_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** Menyambungkan WebRTC lewat proxy (tanpa trickle ICE). Mengembalikan pembersih. */
function connectWebRtc(
  video: HTMLVideoElement,
  src: string,
  talk: boolean,
  onFail: () => void,
  onTalkSender: (sender: RTCRtpSender) => void,
): () => void {
  const pc = new RTCPeerConnection();
  const abort = new AbortController();
  const stream = new MediaStream();

  pc.addTransceiver("video", { direction: "recvonly" });
  const audio = pc.addTransceiver("audio", { direction: talk ? "sendrecv" : "recvonly" });
  if (talk) onTalkSender(audio.sender);

  pc.ontrack = (e) => {
    stream.addTrack(e.track);
    video.srcObject = stream;
    video.play().catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") onFail();
  };

  (async () => {
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIce(pc);
    const res = await fetch(`/api/cctv/webrtc?src=${encodeURIComponent(src)}`, {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: pc.localDescription?.sdp,
      signal: abort.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
  })().catch(() => {
    if (!abort.signal.aborted) onFail();
  });

  return () => {
    abort.abort();
    pc.close();
    video.srcObject = null;
  };
}

function connectHls(
  video: HTMLVideoElement,
  src: string,
  native: boolean,
  onFail: () => void,
): () => void {
  const url = `/api/cctv/hls/stream.m3u8?src=${encodeURIComponent(src)}`;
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
        const hls = new Hls();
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

function SnapshotImage({ url, alt }: { url: string; alt: string }) {
  const [tick, setTick] = useState(0);
  const [broken, setBroken] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Jadwalkan berikutnya setelah selesai, supaya permintaan tidak menumpuk saat kamera lambat.
  const next = (failed: boolean) => {
    setBroken(failed);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTick((t) => t + 1), SNAPSHOT_INTERVAL_MS);
  };

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={withTick(url, tick)}
        alt={alt}
        onLoad={() => next(false)}
        onError={() => next(true)}
        className={`absolute inset-0 size-full object-cover ${broken ? "opacity-0" : ""}`}
      />
      {broken && (
        <p className="absolute inset-0 grid place-items-center text-sm text-ink-muted">Gambar belum tersedia</p>
      )}
    </>
  );
}

const overlayPill = "flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5";
const overlayButton = "grid size-9 place-items-center rounded-full bg-black/55 transition hover:bg-black/75";

function Player({ camera, mode, remote, compact = false }: LivePlayerProps) {
  const caps = useSyncExternalStore(subscribeNever, readCapabilities, serverCapabilities);
  const [failed, setFailed] = useState<LiveTransport[]>([]);
  const [muted, setMuted] = useState(true);
  const [talking, setTalking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const senderRef = useRef<RTCRtpSender | null>(null);
  const micRef = useRef<MediaStreamTrack | null>(null);
  const holdingRef = useRef(false);
  const now = useNow();

  const transport = caps
    ? chooseLiveTransport({
        remote,
        mode,
        hasFrigate: Boolean(camera.frigate),
        canWebRTC: caps.canWebRTC,
        canNativeHls: caps.canNativeHls,
        failed,
      })
    : null;
  const talkable =
    transport !== null &&
    canTalk({ remote, transport, audio: camera.audio, secureContext: caps?.secureContext ?? false });
  const needsHttps =
    !remote && mode === "frigate" && Boolean(camera.frigate) && camera.audio && caps?.secureContext === false;
  const isVideo = transport !== null && transport !== "snapshot";
  const src = camera.frigate;
  const online = camera.online;

  // Setelah jatuh ke snapshot, coba lagi transport terbaik: gangguannya bisa sementara.
  const fellBack = transport === "snapshot" && failed.length > 0;
  useEffect(() => {
    if (!fellBack) return;
    const timer = setTimeout(() => setFailed([]), RETRY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [fellBack]);

  useEffect(() => {
    const video = videoRef.current;
    // Kamera offline tidak disambungkan, agar transport tidak keburu dianggap gagal.
    if (!video || !src || !online || !transport || transport === "snapshot") return;

    let done = false;
    const onFail = () => {
      if (done) return;
      done = true;
      setFailed((f) => (f.includes(transport) ? f : [...f, transport]));
    };
    const timer = setTimeout(onFail, transport === "webrtc" ? WEBRTC_TIMEOUT_MS : HLS_TIMEOUT_MS);
    const onData = () => clearTimeout(timer);
    video.addEventListener("loadeddata", onData);
    video.muted = true;

    const close =
      transport === "webrtc"
        ? connectWebRtc(video, src, talkable, onFail, (sender) => (senderRef.current = sender))
        : connectHls(video, src, transport === "hls-native", onFail);

    return () => {
      done = true;
      clearTimeout(timer);
      video.removeEventListener("loadeddata", onData);
      holdingRef.current = false;
      micRef.current?.stop();
      micRef.current = null;
      senderRef.current = null;
      setTalking(false);
      close();
    };
  }, [transport, src, online, talkable]);

  const toggleAudio = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !muted;
    if (muted) video.play().catch(() => {});
  };

  const stopTalking = () => {
    holdingRef.current = false;
    micRef.current?.stop();
    micRef.current = null;
    senderRef.current?.replaceTrack(null).catch(() => {});
    setTalking(false);
  };

  const startTalking = async () => {
    if (holdingRef.current) return;
    holdingRef.current = true;
    setNotice(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      const [track] = media.getAudioTracks();
      // Tombol sudah dilepas saat izin mikrofon baru diberikan.
      if (!holdingRef.current || !senderRef.current || micRef.current) return track.stop();
      micRef.current = track;
      await senderRef.current.replaceTrack(track);
      // Bisa sudah dilepas selama replaceTrack berjalan.
      setTalking(holdingRef.current);
    } catch {
      stopTalking();
      setNotice("Mikrofon tidak bisa dipakai");
    }
  };

  const saveSnapshot = async () => {
    setNotice(null);
    try {
      const res = await fetch(withTick(snapshotUrl(camera, mode), Date.now()), { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const href = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = snapshotFileName(camera.id, new Date());
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch {
      setNotice("Snapshot gagal diunduh");
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) return await document.exitFullscreen();
      const box = boxRef.current;
      if (box?.requestFullscreen) return await box.requestFullscreen();
      // iPhone hanya bisa layar penuh pada elemen video; snapshot bukan video.
      if (isVideo) {
        (videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)
          ?.webkitEnterFullscreen?.();
      }
    } catch {
      setNotice("Layar penuh tidak tersedia");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div ref={boxRef} className="relative aspect-video overflow-hidden rounded-2xl bg-stone-900/15">
        <video
          ref={videoRef}
          muted
          autoPlay
          playsInline
          onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
          aria-label={`Siaran langsung kamera ${camera.label}`}
          className={`absolute inset-0 size-full object-cover ${isVideo ? "" : "hidden"}`}
        />
        {transport === "snapshot" && online && (
          <SnapshotImage url={snapshotUrl(camera, mode)} alt={`Kamera ${camera.label}`} />
        )}
        {!online && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-stone-900/80 text-on-media">
            <VideoOff className="size-8 opacity-80" aria-hidden />
            <p className="text-sm font-medium">Kamera offline</p>
          </div>
        )}

        <div
          className={`absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-2 bg-gradient-to-t from-black/70 to-transparent text-on-media ${
            compact ? "p-2 pt-8 text-xs" : "p-3 pt-10 text-xs sm:text-sm"
          }`}
        >
          <span className={overlayPill}>{camera.label}</span>
          {!compact && (
            <span className={`${overlayPill} tabular-nums`}>
              <Clock className="size-3.5" aria-hidden />
              {now ? fmtTime(now, true) : "--:--:--"}
            </span>
          )}
          <span className="ml-auto flex items-center gap-1.5">
            {isVideo && online && (
              <button
                type="button"
                onClick={toggleAudio}
                aria-label={muted ? `Nyalakan suara ${camera.label}` : `Matikan suara ${camera.label}`}
                className={overlayButton}
              >
                {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
              </button>
            )}
            <button
              type="button"
              onClick={saveSnapshot}
              aria-label={`Unduh snapshot ${camera.label}`}
              className={overlayButton}
            >
              <Camera className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={`Layar penuh kamera ${camera.label}`}
              className={overlayButton}
            >
              <Maximize className="size-4" aria-hidden />
            </button>
          </span>
        </div>
      </div>

      {!compact && talkable && online && (
        <button
          type="button"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            void startTalking();
          }}
          onPointerUp={stopTalking}
          onPointerCancel={stopTalking}
          onBlur={stopTalking}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) void startTalking();
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") stopTalking();
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-pressed={talking}
          className={`inline-flex min-h-11 touch-none select-none items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
            talking ? "bg-amber-500 text-white" : "bg-chip text-ink"
          }`}
        >
          <Mic className="size-4" aria-hidden />
          {talking ? "Sedang bicara…" : "Tahan untuk bicara"}
        </button>
      )}
      {!compact && needsHttps && <p className="text-xs text-ink-muted">Bicara dua arah butuh HTTPS</p>}
      {notice && (
        <p role="status" className="text-xs text-ink-muted">
          {notice}
        </p>
      )}
    </div>
  );
}

/** Kegagalan transport direset bila kamera, mode, jaringan, atau status online berubah. */
export function LivePlayer(props: LivePlayerProps) {
  const { camera, mode, remote } = props;
  return <Player key={`${camera.id}|${camera.frigate}|${mode}|${remote}|${camera.online}`} {...props} />;
}
