"use client";

/* eslint-disable @next/next/no-img-element -- snapshot kamera berubah tiap 2 detik, next/image tidak cocok */
import { useEffect, useRef, useState } from "react";
import { Camera, Clock, Maximize } from "lucide-react";
import { useHassContext } from "@/hooks/HassProvider";
import { ENTITIES } from "@/lib/entities";
import { fmtAgo, fmtTime, useNow } from "@/lib/format";
import { ActivityCard } from "../BottomCards";
import { PageTitle } from "../Shell";
import { CardTitle, Dot, Glass } from "../ui";

function CameraFeed({ id, name, demo }: { id: string; name: string; demo: boolean }) {
  const [tick, setTick] = useState(0);
  const [failed, setFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const now = useNow();

  useEffect(() => {
    if (demo) return;
    const t = setInterval(() => setTick((x) => x + 1), 2000);
    return () => clearInterval(t);
  }, [demo]);

  const src = demo || failed ? "/demo-carport.png" : `/api/camera/${id}?t=${tick}`;

  return (
    <Glass className="flex flex-col">
      <CardTitle
        right={
          <div className="flex items-center gap-2">
            {(!demo || failed) && (
              <span
                className={`flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
                  failed ? "bg-red-600/12 text-red-800" : "bg-emerald-600/12 text-emerald-800"
                }`}
              >
                <span className={`size-2 rounded-full ${failed ? "bg-red-600" : "bg-emerald-600"}`} aria-hidden />
                {failed ? "Offline" : "Live"}
              </span>
            )}
            <button
              type="button"
              aria-label={`Layar penuh kamera ${name}`}
              onClick={() => boxRef.current?.requestFullscreen()}
              className="grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-stone-900/8 hover:text-ink"
            >
              <Maximize className="size-5" aria-hidden />
            </button>
          </div>
        }
      >
        {name}
      </CardTitle>
      <div ref={boxRef} className="relative aspect-video overflow-hidden rounded-2xl bg-stone-900/15">
        <img src={src} alt={`Kamera ${name}`} onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10 text-sm text-on-media">
          <span className="rounded-full bg-black/55 px-3 py-1.5">{name}</span>
          <span className="ml-auto flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 tabular-nums">
            <Clock className="size-4" aria-hidden />
            {now ? fmtTime(now, true) : "--:--:--"}
          </span>
          <a
            href={demo ? "/demo-carport.png" : `/api/camera/${id}`}
            download={`snapshot-${name.toLowerCase()}`}
            className="flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 transition hover:bg-black/75"
          >
            <Camera className="size-4" aria-hidden />
            Snapshot
          </a>
        </div>
      </div>
    </Glass>
  );
}

export function CctvPage() {
  const hass = useHassContext();
  const now = useNow(30_000);
  const demo = hass.mode === "demo";
  const person = hass.states[ENTITIES.person.id];
  const detecting = person?.state === "on";

  return (
    <div className="space-y-5">
      <PageTitle title="CCTV" subtitle={`${ENTITIES.cameras.length} kamera · snapshot diperbarui tiap 2 detik`} />

      <div className="grid gap-5 xl:grid-cols-2">
        {ENTITIES.cameras.map((c) => (
          <CameraFeed key={c.id} id={c.id} name={c.name} demo={demo} />
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="grid xl:col-span-4">
          <Glass>
            <CardTitle>Status Deteksi</CardTitle>
            {person ? (
              <div className="space-y-3">
                <p className="flex items-center gap-3">
                  <Dot ok={!detecting} />
                  <span className={`text-lg font-semibold ${detecting ? "text-red-700" : "text-ink"}`}>
                    {detecting ? `Ada orang di ${ENTITIES.person.area}` : "Tidak ada orang terdeteksi"}
                  </span>
                </p>
                <p className="text-sm text-ink-soft">
                  Perubahan terakhir: {fmtTime(new Date(person.last_changed))}
                  {now && ` (${fmtAgo(person.last_changed, now)})`}
                </p>
                <p className="text-sm text-ink-muted">Sumber: {ENTITIES.person.id}</p>
              </div>
            ) : (
              <p className="text-sm text-ink-muted">Sensor deteksi (Frigate) belum terhubung.</p>
            )}
          </Glass>
        </div>
        <div className="grid xl:col-span-8">
          <ActivityCard hass={hass} />
        </div>
      </div>
    </div>
  );
}
