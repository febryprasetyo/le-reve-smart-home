"use client";

import { useState } from "react";
import type { FrigateToggleKey } from "@/lib/cctv/control";
import { FRIGATE_TOGGLES, type CameraState } from "@/lib/cctv/frigate-state";
import { labelName } from "@/lib/cctv/labels";
import type { CctvStatus } from "@/lib/cctv/types";
import { ConfirmDialog } from "./ConfirmDialog";
import { sendControl } from "./sendControl";

type Camera = CctvStatus["cameras"][number];

function activityText({ toggles, motion, objects }: CameraState) {
  if (toggles.enabled === false) return "Kamera dimatikan";
  if (objects.length > 0) return `Sedang terlihat: ${objects.map(labelName).join(", ")}`;
  return motion ? "Ada gerakan" : "Tidak ada aktivitas";
}

export function Switch({ checked, dimmed }: { checked: boolean; dimmed?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-7 w-12 shrink-0 rounded-full p-1 transition ${checked ? "bg-amber-500" : "bg-track-strong"} ${
        dimmed ? "opacity-40" : ""
      }`}
    >
      <span className={`size-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`} />
    </span>
  );
}

export function FrigateToggles({
  camera,
  state,
  onChanged,
}: {
  camera: Camera;
  state: CameraState;
  onChanged: () => Promise<void>;
}) {
  const [pending, setPending] = useState<Partial<Record<FrigateToggleKey, boolean>>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const send = async (key: FrigateToggleKey, label: string, on: boolean) => {
    setError(null);
    setPending((p) => ({ ...p, [key]: on }));
    const failed = await sendControl({ kind: "toggle", camera: camera.id, key, on });
    if (failed) setError(`${label}: ${failed}`);
    else await onChanged();
    setPending((p) => ({ ...p, [key]: undefined }));
  };

  const rows = FRIGATE_TOGGLES.filter(
    ({ key }) => state.toggles[key] !== undefined && (key !== "ptz_autotracker" || camera.ptz),
  );
  const off = state.toggles.enabled === false;

  return (
    <>
      <p className="text-sm text-ink-soft">{activityText(state)}</p>
      <ul className="divide-y divide-stone-900/10">
        {rows.map(({ key, label, hint }) => {
          const checked = pending[key] ?? state.toggles[key] === true;
          const blocked = off && key !== "enabled";
          return (
            <li key={key}>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={`${label} ${camera.label}`}
                disabled={blocked || pending[key] !== undefined}
                onClick={() => (key === "enabled" && checked ? setConfirming(true) : void send(key, label, !checked))}
                className="flex min-h-16 w-full items-center gap-4 py-2.5 text-left disabled:cursor-not-allowed"
              >
                <span className="mr-auto min-w-0">
                  <span className="block text-[15px] font-semibold text-ink">{label}</span>
                  <span className="block text-sm text-ink-muted">{hint}</span>
                </span>
                <Switch checked={checked} dimmed={blocked} />
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        title={`Matikan ${camera.label}?`}
        confirmLabel="Matikan kamera"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void send("enabled", "Kamera aktif", false);
        }}
        body={<p>Gambar langsung, deteksi, dan rekaman kamera ini berhenti sampai dinyalakan lagi.</p>}
      />
    </>
  );
}
