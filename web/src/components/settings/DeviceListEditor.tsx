"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import type {
  CameraSource,
  CameraStreamMode,
  DeviceItem,
  DeviceKind,
  DiscoveredEntity,
} from "@/lib/config-schema";
import { detectPurifierMeta, PURIFIER_COMPANIONS } from "@/lib/purifier";
import { EntityPicker } from "./EntityPicker";
import { inputCls, secondaryButtonCls } from "./fields";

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
  /** Ringkas tiap perangkat jadi satu baris; form baru terbuka saat baris ditekan. */
  collapsible?: boolean;
}

const DEFAULT_DOMAINS: Record<DeviceKind, string[]> = {
  light: ["light"],
  ac: ["climate"],
  purifier: ["fan"],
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
  collapsible = false,
}: DeviceListEditorProps) {
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());

  function toggleOpen(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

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
    toggleOpen(newItem.id);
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
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink">
            {title}
            {groupItems.length > 0 && (
              <span className="ml-2 text-base font-normal tabular-nums text-ink-muted">{groupItems.length}</span>
            )}
          </h2>
          {description && <p className="mt-1 text-sm leading-relaxed text-ink-muted">{description}</p>}
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className={secondaryButtonCls}
        >
          <Plus className="size-4" aria-hidden />
          {addLabel}
        </button>
      </div>

      {groupItems.length === 0 ? (
        <p className="text-[15px] text-ink-muted">Belum ada yang ditambahkan.</p>
      ) : (
        <ul className={collapsible ? "divide-y divide-stone-900/15 border-y border-stone-900/15" : "space-y-3"}>
          {groupItems.map((item, idx) => {
            const camMeta = kind === "camera" ? readCameraMeta(item.meta) : null;
            const isOpen = !collapsible || openIds.has(item.id);
            // Baris tanpa nama atau entity dibuang saat disimpan, jadi tandai sebelum itu terjadi.
            const incomplete = !item.name.trim() || !item.entityId.trim();
            return (
              <li
                key={item.id}
                className={collapsible ? "" : "rounded-2xl border border-stone-900/12 bg-chip-soft p-4"}
              >
                {collapsible && (
                  <button
                    type="button"
                    onClick={() => toggleOpen(item.id)}
                    aria-expanded={isOpen}
                    aria-controls={`dev-form-${item.id}`}
                    className="flex w-full items-center gap-4 rounded-xl py-3.5 text-left transition hover:bg-track sm:px-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink">
                        {item.name.trim() || "Perangkat baru"}
                        {item.area?.trim() && (
                          <span className="font-normal text-ink-muted"> · {item.area}</span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[13px] text-ink-muted">
                        {item.entityId || "Entity belum dipilih"}
                      </span>
                    </span>
                    {incomplete ? (
                      <span className="shrink-0 text-sm font-medium text-red-700">Belum lengkap</span>
                    ) : (
                      !item.enabled && <span className="shrink-0 text-sm text-ink-muted">Nonaktif</span>
                    )}
                    <ChevronDown
                      className={`size-5 shrink-0 text-ink-muted transition-transform ${isOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                )}
                {isOpen && (
                  <div id={`dev-form-${item.id}`} className={collapsible ? "pb-6 pt-3 sm:px-3" : ""}>
                    <div className="grid gap-5 md:grid-cols-2">
                      <div className="space-y-2">
                        <label
                          htmlFor={`dev-name-${item.id}`}
                          className="block text-sm font-semibold text-ink"
                        >
                          Nama tampilan
                        </label>
                        <input
                          id={`dev-name-${item.id}`}
                          type="text"
                          value={item.name}
                          onChange={(e) => handleUpdate(item.id, { name: e.target.value })}
                          placeholder="Contoh: Ruang Tamu"
                          className={inputCls}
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
                          if (kind === "purifier" && selected) {
                            patch.meta = {
                              ...item.meta,
                              ...detectPurifierMeta(entityId, entities.map((e) => e.entity_id)),
                            };
                          }
                          handleUpdate(item.id, patch);
                        }}
                      />
                    </div>

                    <div className="mt-5 grid gap-5 md:grid-cols-2">
                      <div className="space-y-2">
                        <label
                          htmlFor={`dev-area-${item.id}`}
                          className="block text-sm font-semibold text-ink"
                        >
                          Area / ruangan (opsional)
                        </label>
                        <input
                          id={`dev-area-${item.id}`}
                          type="text"
                          value={item.area ?? ""}
                          onChange={(e) => handleUpdate(item.id, { area: e.target.value })}
                          placeholder="Contoh: Lantai 1"
                          className={inputCls}
                        />
                      </div>

                      <div className="flex items-end gap-2">
                        <label className="inline-flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border border-stone-900/12 bg-chip px-3.5 text-sm text-ink-soft">
                          <input
                            type="checkbox"
                            checked={item.enabled}
                            onChange={(e) => handleUpdate(item.id, { enabled: e.target.checked })}
                            className="size-5 shrink-0 accent-amber-600"
                          />
                          <span className="truncate font-medium">Aktif di dashboard</span>
                        </label>

                        <button
                          type="button"
                          onClick={() => handleMove(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Pindahkan ${item.name || "perangkat"} ke atas`}
                          className="grid size-12 shrink-0 place-items-center rounded-xl border border-stone-900/12 bg-chip text-ink-soft transition hover:bg-track disabled:opacity-40"
                        >
                          <ArrowUp className="size-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 1)}
                          disabled={idx === groupItems.length - 1}
                          aria-label={`Pindahkan ${item.name || "perangkat"} ke bawah`}
                          className="grid size-12 shrink-0 place-items-center rounded-xl border border-stone-900/12 bg-chip text-ink-soft transition hover:bg-track disabled:opacity-40"
                        >
                          <ArrowDown className="size-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemove(item.id)}
                          aria-label={`Hapus ${item.name || "perangkat"}`}
                          className="grid size-12 shrink-0 place-items-center rounded-xl border border-red-600/25 bg-red-50/70 text-red-700 transition hover:bg-red-100 dark:hover:bg-red-900/40"
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                    </div>

                    {kind === "purifier" && (
                      <div className="mt-5 space-y-4 border-t border-stone-900/15 pt-5">
                        <p className="text-sm leading-relaxed text-ink-muted">
                          Entity pendamping (opsional). Terisi otomatis saat entity purifier dipilih dari daftar. Yang
                          kosong tidak ditampilkan di kartu.
                        </p>
                        <div className="grid gap-5 md:grid-cols-2">
                          {PURIFIER_COMPANIONS.map((c) => {
                            const value = item.meta[c.key];
                            return (
                              <EntityPicker
                                key={c.key}
                                id={`dev-${c.key}-${item.id}`}
                                label={c.label}
                                entities={entities}
                                domainFilter={c.domain}
                                value={typeof value === "string" ? value : ""}
                                loading={entitiesLoading}
                                error={entitiesError}
                                onChange={(entityId) => handleUpdateMeta(item.id, { [c.key]: entityId })}
                              />
                            );
                          })}
                        </div>
                        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-stone-900/12 bg-chip px-3.5 py-2 text-sm font-medium text-ink-soft">
                          <input
                            type="checkbox"
                            checked={item.meta.replacePowerCard !== false}
                            onChange={(e) => handleUpdateMeta(item.id, { replacePowerCard: e.target.checked })}
                            className="size-5 shrink-0 accent-amber-600"
                          />
                          Gantikan kartu Daya Listrik di Beranda
                        </label>
                      </div>
                    )}

                    {camMeta && (
                      <div className="mt-5 grid gap-5 border-t border-stone-900/15 pt-5 md:grid-cols-2">
                        <div className="space-y-2">
                          <label
                            htmlFor={`cam-source-${item.id}`}
                            className="block text-sm font-semibold text-ink"
                          >
                            Sumber stream
                          </label>
                          <select
                            id={`cam-source-${item.id}`}
                            value={camMeta.source}
                            onChange={(e) =>
                              handleUpdateMeta(item.id, { source: e.target.value as CameraSource })
                            }
                            className={inputCls}
                          >
                            <option value="auto">Otomatis (Frigate fallback HA)</option>
                            <option value="ha">Home Assistant</option>
                            <option value="frigate">Frigate langsung</option>
                          </select>
                        </div>

                        <div className="space-y-2">
                          <label
                            htmlFor={`cam-frigate-${item.id}`}
                            className="block text-sm font-semibold text-ink"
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
                              className={inputCls}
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
                              className={inputCls}
                            />
                          )}
                        </div>

                        <div className="space-y-2">
                          <label
                            htmlFor={`cam-mode-${item.id}`}
                            className="block text-sm font-semibold text-ink"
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
                            className={inputCls}
                          >
                            <option value="snapshot">Snapshot (hemat kuota)</option>
                            <option value="mjpeg">Live MJPEG</option>
                          </select>
                        </div>

                        <div className="flex items-end">
                          <label className="inline-flex h-12 w-full cursor-pointer items-center gap-3 rounded-xl border border-stone-900/12 bg-chip px-3.5 text-sm text-ink-soft">
                            <input
                              type="checkbox"
                              checked={camMeta.showOnHome}
                              onChange={(e) =>
                                handleUpdateMeta(item.id, { showOnHome: e.target.checked })
                              }
                              className="size-5 shrink-0 accent-amber-600"
                            />
                            <span className="truncate font-medium">Tampil di Beranda</span>
                          </label>
                        </div>
                      </div>
                    )}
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
