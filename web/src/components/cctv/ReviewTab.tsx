"use client";

/* eslint-disable @next/next/no-img-element -- thumbnail Frigate lewat proxy, next/image tidak cocok */
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, Download, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { mapReview, REVIEW_CHANGED, type ReviewItem } from "@/lib/cctv/review";
import type { CctvStatus } from "@/lib/cctv/types";
import { Glass } from "../ui";
import { ConfirmDialog, Modal } from "./ConfirmDialog";

const SEVERITIES = [
  { id: "alert", label: "Peringatan" },
  { id: "detection", label: "Deteksi" },
] as const;

const DAYS = [1, 3, 7];

const LABELS: Record<string, string> = {
  person: "Orang",
  car: "Mobil",
  motorcycle: "Motor",
  package: "Paket",
};

const labelText = (item: ReviewItem) =>
  item.labels.map((l) => LABELS[l] ?? l).join(", ") || "Gerakan";

const clipUrl = (eventId: string) => `/api/frigate/events/${encodeURIComponent(eventId)}/clip.mp4`;

const fmtWhen = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" });

const chip = (active: boolean) =>
  `min-h-11 shrink-0 rounded-full px-4 text-xs font-semibold transition ${
    active ? "bg-amber-500 text-white" : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
  }`;

const action =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-track text-ink transition hover:bg-track-strong";

const select = "min-h-11 rounded-full border border-stone-900/12 bg-chip px-4 text-xs font-medium text-ink";

function ClipDialog({ item, camera, onClose }: { item: ReviewItem; camera: string; onClose: () => void }) {
  const events = item.detections ?? [];
  const [eventId, setEventId] = useState(events[0]);
  const [failed, setFailed] = useState<string | null>(null);
  const titleId = useId();

  return (
    <Modal labelledBy={titleId} onClose={onClose} className="max-w-3xl">
      <header className="flex items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="truncate text-base font-semibold text-ink">
            {labelText(item)} di {camera}
          </h2>
          <p className="text-xs tabular-nums text-ink-muted">{fmtWhen(item.start)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Tutup pemutar klip" className={action}>
          <X className="size-5" aria-hidden />
        </button>
      </header>
      {eventId && failed !== eventId ? (
        <video
          key={eventId}
          controls
          autoPlay
          playsInline
          preload="metadata"
          src={clipUrl(eventId)}
          onError={() => setFailed(eventId)}
          className="aspect-video w-full bg-black"
        />
      ) : (
        <p role="status" className="bg-black/90 px-5 py-14 text-center text-sm text-white">
          Klip tidak tersedia
        </p>
      )}
      {eventId && (
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          {events.length > 1 &&
            events.map((id, i) => (
              <button key={id} type="button" aria-pressed={id === eventId} onClick={() => setEventId(id)} className={chip(id === eventId)}>
                Klip {i + 1}
              </button>
            ))}
          <a href={clipUrl(eventId)} download={`${item.camera}-${eventId}.mp4`} className={`${chip(false)} ml-auto inline-flex items-center gap-1.5`}>
            <Download className="size-4" aria-hidden />
            Unduh Klip
          </a>
        </div>
      )}
    </Modal>
  );
}

type Result = { key: string; items: ReviewItem[]; error: string | null };

function ReviewList({ status }: { status: CctvStatus }) {
  const [severity, setSeverity] = useState<ReviewItem["severity"]>("alert");
  const [days, setDays] = useState(1);
  const [camera, setCamera] = useState("all");
  const [label, setLabel] = useState("all");
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result>({ key: "", items: [], error: null });
  const [actionError, setActionError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<ReviewItem | null>(null);
  const [deleting, setDeleting] = useState<ReviewItem | null>(null);
  const [deleteError, setDeleteError] = useState<{ text: string; locked: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Frigate tidak menghapus item review saat event dihapus; sembunyikan selama halaman terbuka.
  const removed = useRef(new Set<string>());

  const key = `${days}|${camera}|${label}|${reload}`;
  const loading = result.key !== key;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      after: String(Math.floor(Date.now() / 1000) - days * 86_400),
      limit: "100",
    });
    if (camera !== "all") params.set("cameras", camera);
    if (label !== "all") params.set("labels", label);
    fetch(`/api/cctv/frigate/api/review?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Gagal memuat riwayat (${res.status})`);
        const items = mapReview(await res.json()).filter((i) => !removed.current.has(i.id));
        setResult({ key, items, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const error = err instanceof Error ? err.message : "Gagal memuat riwayat";
        setResult({ key, items: [], error });
      });
    return () => controller.abort();
  }, [key, days, camera, label]);

  const cameras = status.cameras.flatMap((c) => (c.frigate ? [{ name: c.frigate, label: c.label }] : []));
  const cameraLabel = (name: string) => cameras.find((c) => c.name === name)?.label ?? name;
  const items = loading ? [] : result.items.filter((i) => i.severity === severity);
  const unviewed = items.filter((i) => !i.viewed).map((i) => i.id);

  const markViewed = async (ids: string[]) => {
    setActionError(null);
    try {
      const res = await fetch("/api/cctv/review/viewed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error();
      setResult((r) => ({
        ...r,
        items: r.items.map((i) => (ids.includes(i.id) ? { ...i, viewed: true } : i)),
      }));
      window.dispatchEvent(new Event(REVIEW_CHANGED));
    } catch {
      setActionError("Gagal menandai sebagai dilihat");
    }
  };

  const openDelete = (item: ReviewItem) => {
    setDeleteError(null);
    setDeleting(item);
  };

  const cancelDelete = () => {
    // Selama penghapusan berjalan dialog tidak boleh ditutup: hasilnya harus terlihat.
    if (!busy) setDeleting(null);
  };

  const confirmDelete = async () => {
    if (busy || !deleting?.detections) return;
    setBusy(true);
    setDeleteError(null);
    try {
      for (const eventId of deleting.detections) {
        const res = await fetch(`/api/cctv/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
        // 404: event sudah terhapus, misalnya pada percobaan sebelumnya.
        if (res.ok || res.status === 404) continue;
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setDeleteError({ text: body?.error ?? `Gagal menghapus (${res.status})`, locked: res.status === 403 });
        return;
      }
      const { id } = deleting;
      removed.current.add(id);
      setResult((r) => ({ ...r, items: r.items.filter((i) => i.id !== id) }));
      setDeleting(null);
      // Kartu pemicu sudah hilang, jadi fokus dipindahkan ke judul daftar.
      requestAnimationFrame(() => headingRef.current?.focus());
      // Frigate tetap menyimpan item review: tandai dilihat supaya hilang dari badge.
      // markViewed juga menyiarkan REVIEW_CHANGED.
      await markViewed([id]);
    } catch {
      setDeleteError({ text: "Tidak dapat terhubung ke server", locked: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Glass className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-[17px] font-semibold text-ink">
          Riwayat Deteksi
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={unviewed.length === 0}
            onClick={() => void markViewed(unviewed)}
            className={`${chip(false)} inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Check className="size-4" aria-hidden />
            Tandai semua dilihat
          </button>
          <button
            type="button"
            onClick={() => setReload((v) => v + 1)}
            disabled={loading}
            className={`${chip(false)} inline-flex items-center gap-1.5 disabled:opacity-50`}
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
            Muat Ulang
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Tingkat" className="flex gap-1.5">
          {SEVERITIES.map((s) => (
            <button key={s.id} type="button" aria-pressed={severity === s.id} onClick={() => setSeverity(s.id)} className={chip(severity === s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Rentang waktu" className="flex gap-1.5">
          {DAYS.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={chip(days === d)}>
              {d} hari
            </button>
          ))}
        </div>
        <select aria-label="Filter kamera" value={camera} onChange={(e) => setCamera(e.target.value)} className={select}>
          <option value="all">Semua Kamera</option>
          {cameras.map((c) => (
            <option key={c.name} value={c.name}>
              {c.label}
            </option>
          ))}
        </select>
        <select aria-label="Filter label" value={label} onChange={(e) => setLabel(e.target.value)} className={select}>
          <option value="all">Semua Label</option>
          {Object.entries(LABELS).map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </div>

      {actionError && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {actionError}
        </p>
      )}

      {loading ? (
        <p role="status" className="py-10 text-center text-sm text-ink-muted">
          Memuat riwayat…
        </p>
      ) : result.error ? (
        <p role="alert" className="py-10 text-center text-sm font-medium text-red-700 dark:text-red-400">
          {result.error}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-900/15 py-10 text-center">
          <ShieldAlert className="mx-auto size-7 text-ink-muted" aria-hidden />
          <p className="mt-2 text-sm font-medium text-ink">Belum ada deteksi untuk filter ini.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => {
            const name = `${labelText(item)} di ${cameraLabel(item.camera)}, ${fmtWhen(item.start)}`;
            const first = item.detections?.[0];
            return (
              <li key={item.id} className="rounded-2xl border border-stone-900/10 bg-chip">
                <button type="button" onClick={() => setPlaying(item)} aria-label={`Putar klip: ${name}`} className="block aspect-video w-full rounded-t-2xl bg-stone-900/20">
                  {item.thumb && <img src={item.thumb} alt="" loading="lazy" className="size-full rounded-t-2xl object-cover" />}
                </button>
                <div className="space-y-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{labelText(item)}</p>
                    <p className="truncate text-xs tabular-nums text-ink-muted">
                      {cameraLabel(item.camera)} · {fmtWhen(item.start)}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {item.viewed ? "Sudah dilihat" : "Belum dilihat"}
                      {item.zones.length > 0 && ` · ${item.zones.join(", ")}`}
                    </p>
                  </div>
                  <div className="flex justify-end gap-1.5">
                    {!item.viewed && (
                      <button type="button" onClick={() => void markViewed([item.id])} aria-label={`Tandai dilihat: ${name}`} title="Tandai dilihat" className={action}>
                        <Check className="size-4" aria-hidden />
                      </button>
                    )}
                    {first && (
                      <>
                        <a href={clipUrl(first)} download={`${item.camera}-${first}.mp4`} aria-label={`Unduh klip: ${name}`} title="Unduh klip" className={action}>
                          <Download className="size-4" aria-hidden />
                        </a>
                        <button type="button" onClick={() => openDelete(item)} aria-label={`Hapus: ${name}`} title="Hapus" className={action}>
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {playing && <ClipDialog item={playing} camera={cameraLabel(playing.camera)} onClose={() => setPlaying(null)} />}

      <ConfirmDialog
        open={deleting !== null}
        title="Hapus event"
        confirmLabel="Hapus"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={cancelDelete}
        body={
          <>
            <p>
              Hapus {(deleting?.detections?.length ?? 0) > 1 ? `${deleting?.detections?.length} event` : "event"} ini? Klip dan snapshot ikut terhapus dan tidak bisa dikembalikan.
            </p>
            {deleteError && (
              <p role="alert" className="font-medium text-red-700 dark:text-red-400">
                {deleteError.text}
              </p>
            )}
            {deleteError?.locked && (
              <Link href="/pengaturan" className="inline-flex min-h-11 items-center font-semibold text-amber-700 underline dark:text-amber-500">
                Buka kunci di Pengaturan
              </Link>
            )}
          </>
        }
      />
    </Glass>
  );
}

export function ReviewTab({ status }: { status: CctvStatus }) {
  const { config } = useConfig();
  if (!config) return <p className="py-14 text-center text-sm text-ink-muted">Memuat riwayat…</p>;
  if (!config.modules.frigateEvents) {
    return (
      <Glass className="py-14 text-center">
        <p className="text-sm text-ink-muted">Riwayat deteksi dinonaktifkan di Pengaturan</p>
      </Glass>
    );
  }
  return <ReviewList status={status} />;
}
