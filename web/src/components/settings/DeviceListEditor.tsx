"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type {
  CameraSource,
  CameraStreamMode,
  DeviceItem,
  DeviceKind,
  DiscoveredEntity,
} from "@/lib/config-schema";
import { EntityPicker } from "./EntityPicker";

export interface DeviceListEditorProps {
  kind: DeviceKind;
  title: string;
  description?: string;
  devices: DeviceItem[];
  onChange: (nextAllDevices: DeviceItem[]) => void;
  entities: DiscoveredEntity[];
  entitiesLoading?: boolean;
  entitiesError?: string | null;
  domainFilter?: string | string[];
  frigateCameras?: string[];
  addLabel?: string;
}

const DEFAULT_DOMAINS: Record<DeviceKind, string[]> = {
  light: ["light"],
  ac: ["climate"],
  camera: ["camera"],
  switch: ["switch", "input_boolean", "fan"],
  sensor: ["sensor", "binary_sensor"],
  script: ["script", "scene"],
  network: ["binary_sensor", "sensor", "device_tracker"],
};

function createDeviceId(kind: DeviceKind): string {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${kind}-${suffix}`;
}

function readCameraMeta(meta: Record<string, unknown>): {
  source: CameraSource;
  frigateCamera: string;
  defaultMode: CameraStreamMode;
  showOnHome: boolean;
} {
  const source =
    meta.source === "ha" || meta.source === "frigate" || meta.source === "auto"
      ? meta.source
      : "auto";
  const defaultMode = meta.defaultMode === "mjpeg" ? "mjpeg" : "snapshot";
  const frigateCamera = typeof meta.frigateCamera === "string" ? meta.frigateCamera : "";
  const showOnHome = typeof meta.showOnHome === "boolean" ? meta.showOnHome : true;
  return { source, frigateCamera, defaultMode, showOnHome };
}

export function DeviceListEditor({
  kind,
  title,
  description,
  devices,
  onChange,
  entities,
  entitiesLoading = false,
  entitiesError = null,
  domainFilter,
  frigateCameras = [],
  addLabel = "Tambah",
}: DeviceListEditorProps) {
  const groupItems = devices
    .filter((d) => d.kind === kind)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const otherItems = devices.filter((d) => d.kind !== kind);

  function commitGroup(updatedGroup: DeviceItem[]) {
    const normalized = updatedGroup.map((item, idx) => ({
      ...item,
      sortOrder: idx,
    }));
    onChange([...otherItems, ...normalized]);
  }

  function handleAdd() {
    const defaultMeta: Record<string, unknown> =
      kind === "camera"
        ? {
            source: "auto",
            frigateCamera: "",
            defaultMode: "snapshot",
            showOnHome: true,
          }
        : {};
    const newItem: DeviceItem = {
      id: createDeviceId(kind),
      kind,
      entityId: "",
      name: "",
      area: "",
      icon: null,
      meta: defaultMeta,
      sortOrder: groupItems.length,
      enabled: true,
    };
    commitGroup([...groupItems, newItem]);
  }

  function handleUpdate(id: string, patch: Partial<DeviceItem>) {
    commitGroup(groupItems.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function handleUpdateMeta(id: string, patch: Record<string, unknown>) {
    commitGroup(
      groupItems.map((item) =>
        item.id === id ? { ...item, meta: { ...item.meta, ...patch } } : item
      )
    );
  }

  function handleRemove(id: string) {
    commitGroup(groupItems.filter((item) => item.id !== id));
  }

  function handleMove(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= groupItems.length) return;
    const copy = groupItems.slice();
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    commitGroup(copy);
  }

  const effectiveDomainFilter = domainFilter ?? DEFAULT_DOMAINS[kind];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          {description && <p className="text-xs text-ink-muted">{description}</p>}
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border border-amber-600/35 bg-amber-50/80 px-4 text-sm font-semibold text-amber-800 transition hover:bg-amber-100/90"
        >
          <Plus className="size-4" aria-hidden />
          {addLabel}
        </button>
      </div>

      {groupItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-900/20 bg-chip-soft px-4 py-5 text-center text-sm text-ink-muted">
          Belum ada perangkat dalam daftar ini. Tekan &quot;{addLabel}&quot; untuk menambahkan.
        </div>
      ) : (
        <ul className="space-y-3">
          {groupItems.map((item, idx) => {
            const camMeta = kind === "camera" ? readCameraMeta(item.meta) : null;
            return (
              <li
                key={item.id}
                className="rounded-2xl border border-stone-900/12 bg-chip-soft p-4"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`dev-name-${item.id}`}
                      className="block text-xs font-semibold text-ink-soft"
                    >
                      Nama tampilan
                    </label>
                    <input
                      id={`dev-name-${item.id}`}
                      type="text"
                      value={item.name}
                      onChange={(e) => handleUpdate(item.id, { name: e.target.value })}
                      placeholder="Contoh: Ruang Tamu"
                      className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>

                  <EntityPicker
                    id={`dev-entity-${item.id}`}
                    label="Entity Home Assistant"
                    entities={entities}
                    domainFilter={effectiveDomainFilter}
                    value={item.entityId}
                    loading={entitiesLoading}
                    error={entitiesError}
                    onChange={(entityId, selected) => {
                      const patch: Partial<DeviceItem> = { entityId };
                      if (!item.name.trim() && selected?.friendly_name) {
                        patch.name = selected.friendly_name;
                      }
                      handleUpdate(item.id, patch);
                    }}
                  />
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`dev-area-${item.id}`}
                      className="block text-xs font-semibold text-ink-soft"
                    >
                      Area / ruangan (opsional)
                    </label>
                    <input
                      id={`dev-area-${item.id}`}
                      type="text"
                      value={item.area ?? ""}
                      onChange={(e) => handleUpdate(item.id, { area: e.target.value })}
                      placeholder="Contoh: Lantai 1"
                      className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>

                  <div className="flex items-end gap-2">
                    <label className="inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-2xl border border-stone-900/12 bg-chip px-3.5 text-sm text-ink-soft">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) => handleUpdate(item.id, { enabled: e.target.checked })}
                        className="size-4 accent-amber-600"
                      />
                      <span className="truncate font-medium">Aktif di dashboard</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Pindahkan ${item.name || "perangkat"} ke atas`}
                      className="grid size-11 shrink-0 place-items-center rounded-2xl border border-stone-900/12 bg-chip text-ink-soft transition hover:bg-track disabled:opacity-40"
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === groupItems.length - 1}
                      aria-label={`Pindahkan ${item.name || "perangkat"} ke bawah`}
                      className="grid size-11 shrink-0 place-items-center rounded-2xl border border-stone-900/12 bg-chip text-ink-soft transition hover:bg-track disabled:opacity-40"
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(item.id)}
                      aria-label={`Hapus ${item.name || "perangkat"}`}
                      className="grid size-11 shrink-0 place-items-center rounded-2xl border border-red-600/25 bg-red-50/70 text-red-700 transition hover:bg-red-100 dark:hover:bg-red-900/40"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                </div>

                {camMeta && (
                  <div className="mt-3 grid gap-3 border-t border-stone-900/10 pt-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`cam-source-${item.id}`}
                        className="block text-xs font-semibold text-ink-soft"
                      >
                        Sumber stream
                      </label>
                      <select
                        id={`cam-source-${item.id}`}
                        value={camMeta.source}
                        onChange={(e) =>
                          handleUpdateMeta(item.id, { source: e.target.value as CameraSource })
                        }
                        className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3 text-sm text-ink outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                      >
                        <option value="auto">Otomatis (Frigate fallback HA)</option>
                        <option value="ha">Home Assistant</option>
                        <option value="frigate">Frigate langsung</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`cam-frigate-${item.id}`}
                        className="block text-xs font-semibold text-ink-soft"
                      >
                        Nama kamera Frigate
                      </label>
                      {frigateCameras.length > 0 ? (
                        <select
                          id={`cam-frigate-${item.id}`}
                          value={camMeta.frigateCamera}
                          onChange={(e) =>
                            handleUpdateMeta(item.id, { frigateCamera: e.target.value })
                          }
                          className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3 text-sm text-ink outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                        >
                          <option value="">Tidak dipetakan</option>
                          {frigateCameras.map((cam) => (
                            <option key={cam} value={cam}>
                              {cam}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={`cam-frigate-${item.id}`}
                          type="text"
                          value={camMeta.frigateCamera}
                          onChange={(e) =>
                            handleUpdateMeta(item.id, { frigateCamera: e.target.value })
                          }
                          placeholder="Contoh: carport"
                          className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                        />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`cam-mode-${item.id}`}
                        className="block text-xs font-semibold text-ink-soft"
                      >
                        Mode awal
                      </label>
                      <select
                        id={`cam-mode-${item.id}`}
                        value={camMeta.defaultMode}
                        onChange={(e) =>
                          handleUpdateMeta(item.id, {
                            defaultMode: e.target.value as CameraStreamMode,
                          })
                        }
                        className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3 text-sm text-ink outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                      >
                        <option value="snapshot">Snapshot (hemat kuota)</option>
                        <option value="mjpeg">Live MJPEG</option>
                      </select>
                    </div>

                    <div className="flex items-end">
                      <label className="inline-flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-2xl border border-stone-900/12 bg-chip px-3.5 text-sm text-ink-soft">
                        <input
                          type="checkbox"
                          checked={camMeta.showOnHome}
                          onChange={(e) =>
                            handleUpdateMeta(item.id, { showOnHome: e.target.checked })
                          }
                          className="size-4 accent-amber-600"
                        />
                        <span className="truncate font-medium">Tampil di Beranda</span>
                      </label>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
