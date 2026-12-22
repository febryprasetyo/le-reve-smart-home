"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useHassContext } from "@/hooks/HassProvider";
import { cameraInfo, TOGGLE_KEYS, toggleEntity, type ToggleKey } from "@/lib/cctv/control";
import type { CctvStatus } from "@/lib/cctv/types";
import { Glass } from "../ui";
import { sendControl } from "./sendControl";

// Status HA bisa sedikit terlambat setelah perintah diterima.
const SETTLE_MS = 1000;

const LABELS: Record<ToggleKey, string> = {
  detect: "Deteksi objek",
  recordings: "Rekaman",
  snapshots: "Snapshot",
  motion: "Deteksi gerakan",
};

type Camera = CctvStatus["cameras"][number];
type FrigateCameras = Record<string, unknown>;

function CameraToggles({ camera, offline }: { camera: Camera; offline: boolean }) {
  const hass = useHassContext();
  // Nilai optimistis selama perintah berjalan; dibuang saat gagal sehingga kembali ke status HA.
  const [pending, setPending] = useState<Partial<Record<ToggleKey, boolean>>>({});
  const [error, setError] = useState<string | null>(null);

  const toggle = async (key: ToggleKey, on: boolean) => {
    setError(null);
    setPending((p) => ({ ...p, [key]: on }));
    const failed = await sendControl({ kind: "toggle", camera: camera.id, key, on });
    if (failed) {
      setError(`${LABELS[key]}: ${failed}`);
    } else {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      await hass.refreshStates();
    }
    setPending((p) => ({ ...p, [key]: undefined }));
  };

  const rows = TOGGLE_KEYS.map((key) => {
    const entity = toggleEntity(camera.haPrefix, key);
    return { key, entity, state: hass.states[entity]?.state };
  });
  const missing = !offline && !hass.loading && rows.some((r) => r.state === undefined);

  return (
    <>
      <ul className="divide-y divide-stone-900/10">
        {rows.map(({ key, entity, state }) => {
          const busy = pending[key] !== undefined;
          const known = state === "on" || state === "off";
          const checked = pending[key] ?? state === "on";
          // Saat HA putus, cukup satu pesan di atas halaman.
          const note = offline
            ? null
            : hass.loading
            ? "Memuat…"
            : state === undefined
              ? "Entity tidak ditemukan di HA"
              : !known
                ? "Entity tidak tersedia di HA"
                : null;
          return (
            <li key={key}>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={`${LABELS[key]} ${camera.label}`}
                aria-describedby={note ? `${entity}-note` : undefined}
                disabled={!known || busy}
                onClick={() => void toggle(key, !checked)}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:cursor-not-allowed"
              >
                <span className="mr-auto min-w-0">
                  <span className="block text-sm font-semibold text-ink">{LABELS[key]}</span>
                  {note && (
                    <span id={`${entity}-note`} className="block text-xs text-ink-muted">
                      {note}
                    </span>
                  )}
                </span>
                <span
                  aria-hidden
                  className={`flex h-7 w-12 shrink-0 rounded-full p-1 transition ${
                    checked ? "bg-amber-500" : "bg-track-strong"
                  } ${known ? "" : "opacity-40"}`}
                >
                  <span className={`size-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {missing && (
        <p className="text-xs text-ink-muted">
          Saklar memakai entity <code className="break-all">switch.{camera.haPrefix}_*</code>. Bila sudah ada di HA,
          daftarkan di{" "}
          <Link href="/perangkat" className="font-semibold text-ink underline underline-offset-2">
            Perangkat
          </Link>
          .
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  );
}

function CameraDetails({ camera, config }: { camera: Camera; config: FrigateCameras | null }) {
  if (!camera.frigate || !config) {
    return <p className="text-xs text-ink-muted">Info retensi dan objek tidak tersedia.</p>;
  }
  const { retention, objects } = cameraInfo(config[camera.frigate]);
  return (
    <dl className="space-y-2 text-xs">
      <div>
        <dt className="font-semibold text-ink-soft">Retensi</dt>
        <dd className="text-ink-muted">{retention.join(" · ") || "Tidak diatur"}</dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-soft">Objek dilacak</dt>
        <dd className="text-ink-muted">{objects.join(", ") || "Tidak diatur"}</dd>
      </div>
    </dl>
  );
}

export function SettingsTab({ status }: { status: CctvStatus }) {
  const hass = useHassContext();
  const [config, setConfig] = useState<FrigateCameras | null>(null);
  const frigate = status.mode === "frigate";

  useEffect(() => {
    if (!frigate) return;
    const controller = new AbortController();
    fetch("/api/cctv/frigate/api/config", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as { cameras?: FrigateCameras };
        setConfig(body.cameras ?? {});
      })
      // Info tambahan saja: saklar tetap bisa dipakai.
      .catch(() => {});
    return () => controller.abort();
  }, [frigate]);

  if (status.cameras.length === 0) {
    return (
      <Glass className="py-14 text-center">
        <p className="text-sm text-ink-muted">
          Belum ada kamera. Tambahkan di{" "}
          <Link href="/perangkat" className="font-semibold text-ink underline underline-offset-2">
            Perangkat
          </Link>
          .
        </p>
      </Glass>
    );
  }

  const offline = hass.mode === "unconfigured" || hass.error !== null;

  return (
    <div className="space-y-4">
      {offline && (
        <p role="status" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-ink">
          Home Assistant tidak terhubung
        </p>
      )}
      <ul className="grid gap-5 lg:grid-cols-2">
        {status.cameras.map((camera) => (
          <li key={camera.id} className="grid min-w-0">
            <Glass className="space-y-3">
              <h2 className="truncate text-[17px] font-semibold text-ink">{camera.label}</h2>
              <CameraToggles camera={camera} offline={offline} />
              <CameraDetails camera={camera} config={frigate ? config : null} />
            </Glass>
          </li>
        ))}
      </ul>
    </div>
  );
}
