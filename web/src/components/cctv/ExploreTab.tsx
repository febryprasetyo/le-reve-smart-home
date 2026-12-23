"use client";

/* eslint-disable @next/next/no-img-element -- thumbnail Frigate lewat proxy, next/image tidak cocok */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Download, Search, Star, Trash2, X } from "lucide-react";
import { EVENTS_PAGE_SIZE, type TrackedEvent } from "@/lib/cctv/events";
import { LABELS, labelName } from "@/lib/cctv/labels";
import { wibDateTime } from "@/lib/cctv/timeline";
import type { CctvStatus } from "@/lib/cctv/types";
import { Glass } from "../ui";
import { ActionError, OFFLINE, readFailure, type Failure } from "./ActionError";
import { ConfirmDialog, Modal } from "./ConfirmDialog";
import { action, chip, select } from "./styles";

const RANGES = [
  { days: 1, label: "1 hari" },
  { days: 7, label: "7 hari" },
  { days: 30, label: "30 hari" },
  { days: 0, label: "Semua" },
];

const SORTS = [
  { id: "date_desc", label: "Terbaru" },
  { id: "date_asc", label: "Terlama" },
  { id: "score_desc", label: "Skor tertinggi" },
];

const asset = (id: string, name: string) => `/api/cctv/events/${encodeURIComponent(id)}/${name}`;
const percent = (score: number) => `${Math.round(score * 100)}%`;
const title = (e: TrackedEvent) => (e.subLabel ? `${labelName(e.label)}: ${e.subLabel}` : labelName(e.label));

type Result = { key: string; events: TrackedEvent[]; more: boolean; error: string | null };

async function loadEvents(params: URLSearchParams, signal?: AbortSignal): Promise<TrackedEvent[]> {
  const res = await fetch(`/api/cctv/events?${params}`, { cache: "no-store", signal });
  if (!res.ok) throw new Error((await readFailure(res, "Gagal memuat objek")).text);
  return ((await res.json()) as { events: TrackedEvent[] }).events;
}

function EventDialog({
  event,
  camera,
  onClose,
  onFavorite,
  onDelete,
  error,
}: {
  event: TrackedEvent;
  camera: string;
  onClose: () => void;
  onFavorite: () => void;
  onDelete: () => void;
  error: Failure | null;
}) {
  const titleId = useId();
  const [clipFailed, setClipFailed] = useState(false);
  const showClip = event.hasClip && !clipFailed;
  const facts: [string, string][] = [
    ["Kamera", camera],
    ["Waktu", wibDateTime(event.start)],
    ["Durasi", event.end === null ? "Masih berlangsung" : `${Math.max(1, Math.round(event.end - event.start))} detik`],
  ];
  if (event.score !== null) facts.push(["Skor", percent(event.score)]);
  if (event.zones.length > 0) facts.push(["Zona", event.zones.join(", ")]);

  return (
    <Modal labelledBy={titleId} onClose={onClose} className="max-w-3xl">
      <header className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 id={titleId} className="min-w-0 truncate text-lg font-semibold text-ink">
          {title(event)}
        </h2>
        <button type="button" onClick={onClose} aria-label="Tutup rincian" className={action}>
          <X className="size-5" aria-hidden />
        </button>
      </header>
      {showClip ? (
        <video
          controls
          autoPlay
          playsInline
          preload="metadata"
          src={asset(event.id, "clip.mp4")}
          onError={() => setClipFailed(true)}
          className="aspect-video w-full bg-black"
        />
      ) : (
        <img
          src={asset(event.id, event.hasSnapshot ? "snapshot.jpg" : "thumbnail.jpg")}
          alt={`${title(event)} di ${camera}`}
          className="aspect-video w-full bg-black object-contain"
        />
      )}
      <div className="space-y-4 px-5 py-4">
        {!showClip && <p className="text-sm text-ink-muted">Klip tidak tersedia, menampilkan gambar.</p>}
        {event.description && <p className="max-w-[65ch] text-sm leading-relaxed text-ink">{event.description}</p>}
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {facts.map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-ink-muted">{name}</dt>
              <dd className="break-words font-semibold tabular-nums text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <ActionError error={error} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={event.favorite}
            onClick={onFavorite}
            className={`${chip(event.favorite)} inline-flex items-center gap-1.5`}
          >
            <Star className={`size-4 ${event.favorite ? "fill-current" : ""}`} aria-hidden />
            {event.favorite ? "Favorit" : "Jadikan favorit"}
          </button>
          {event.hasClip && (
            <a
              href={asset(event.id, "clip.mp4")}
              download={`${event.camera}-${event.id}.mp4`}
              className={`${chip(false)} inline-flex items-center gap-1.5`}
            >
              <Download className="size-4" aria-hidden />
              Unduh klip
            </a>
          )}
          {event.hasSnapshot && (
            <a
              href={asset(event.id, "snapshot.jpg")}
              download={`${event.camera}-${event.id}.jpg`}
              className={`${chip(false)} inline-flex items-center gap-1.5`}
            >
              <Download className="size-4" aria-hidden />
              Unduh gambar
            </a>
          )}
          <button type="button" onClick={onDelete} className={`${chip(false)} inline-flex items-center gap-1.5`}>
            <Trash2 className="size-4" aria-hidden />
            Hapus
          </button>
        </div>
        <p className="text-sm text-ink-muted">Favorit disimpan Frigate tanpa batas waktu retensi.</p>
      </div>
    </Modal>
  );
}

export function ExploreTab({ status }: { status: CctvStatus }) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [days, setDays] = useState(7);
  const [camera, setCamera] = useState("");
  const [label, setLabel] = useState("");
  const [sort, setSort] = useState("date_desc");
  const [favorites, setFavorites] = useState(false);
  const [result, setResult] = useState<Result>({ key: "", events: [], more: false, error: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TrackedEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<Failure | null>(null);

  const filter = new URLSearchParams();
  if (query) filter.set("q", query);
  else filter.set("sort", sort);
  if (camera) filter.set("camera", camera);
  if (label) filter.set("label", label);
  if (favorites) filter.set("favorites", "1");
  const key = `${days}&${filter}`;
  const loading = result.key !== key;

  useEffect(() => {
    const controller = new AbortController();
    const [range, rest] = [key.slice(0, key.indexOf("&")), key.slice(key.indexOf("&") + 1)];
    const params = new URLSearchParams(rest);
    if (range !== "0") params.set("after", String(Math.floor(Date.now() / 1000) - Number(range) * 86_400));
    loadEvents(params, controller.signal)
      .then((events) => setResult({ key, events, more: events.length >= EVENTS_PAGE_SIZE, error: null }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key, events: [], more: false, error: err instanceof Error ? err.message : "Gagal memuat objek" });
      });
    return () => controller.abort();
  }, [key]);

  const cameras = status.cameras.flatMap((c) => (c.frigate ? [{ name: c.frigate, label: c.label }] : []));
  const cameraLabel = (name: string) => cameras.find((c) => c.name === name)?.label ?? name;
  const events = loading ? [] : result.events;
  const open = result.events.find((e) => e.id === openId);
  // Halaman berikutnya dihitung dari waktu objek terakhir, jadi hanya berlaku untuk urutan waktu.
  const canLoadMore = !loading && result.more && !query && sort !== "score_desc";

  const loadMore = async () => {
    const last = result.events.at(-1);
    if (!last || loadingMore) return;
    setLoadingMore(true);
    const params = new URLSearchParams(filter);
    if (sort === "date_asc") params.set("after", String(last.start));
    else {
      params.set("before", String(last.start));
      if (days) params.set("after", String(Math.floor(Date.now() / 1000) - days * 86_400));
    }
    try {
      const next = await loadEvents(params);
      setActionError(null);
      setResult((r) => {
        if (r.key !== key) return r;
        const known = new Set(r.events.map((e) => e.id));
        return {
          ...r,
          events: [...r.events, ...next.filter((e) => !known.has(e.id))],
          more: next.length >= EVENTS_PAGE_SIZE,
        };
      });
    } catch (err) {
      setActionError({ text: err instanceof Error ? err.message : "Gagal memuat objek", locked: false });
    } finally {
      setLoadingMore(false);
    }
  };

  const search = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    setQuery(text.length >= 2 ? text : "");
  };

  const toggleFavorite = async (event: TrackedEvent) => {
    setActionError(null);
    const favorite = !event.favorite;
    try {
      const res = await fetch(`/api/cctv/events/${encodeURIComponent(event.id)}/retain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite }),
      });
      if (!res.ok) return setActionError(await readFailure(res, "Gagal mengubah favorit"));
      setResult((r) => ({ ...r, events: r.events.map((e) => (e.id === event.id ? { ...e, favorite } : e)) }));
    } catch {
      setActionError(OFFLINE);
    }
  };

  const confirmDelete = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/cctv/events/${encodeURIComponent(deleting.id)}`, { method: "DELETE" });
      // 404: sudah terhapus sebelumnya.
      if (!res.ok && res.status !== 404) return setActionError(await readFailure(res, "Gagal menghapus"));
      setResult((r) => ({ ...r, events: r.events.filter((e) => e.id !== deleting.id) }));
      setDeleting(null);
    } catch {
      setActionError(OFFLINE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Glass className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">Jelajah Objek</h2>
        <p className="mt-1 text-sm text-ink-muted">Semua objek yang dilacak Frigate, termasuk yang tidak masuk Review.</p>
      </div>

      <form role="search" onSubmit={search} className="flex gap-2">
        <input
          type="search"
          value={draft}
          maxLength={120}
          onChange={(e) => {
            setDraft(e.target.value);
            if (!e.target.value) setQuery("");
          }}
          aria-label="Cari objek dengan kata"
          placeholder="Cari dengan kata, mis. orang berbaju merah"
          className="h-12 min-w-0 flex-1 rounded-xl border border-stone-900/25 bg-chip px-4 text-[15px] text-ink outline-none placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
        />
        <button type="submit" className={`${chip(true)} inline-flex items-center gap-1.5`}>
          <Search className="size-4" aria-hidden />
          Cari
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Rentang waktu" className="flex flex-wrap gap-1.5">
          {RANGES.map((r) => (
            <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)} className={chip(days === r.days)}>
              {r.label}
            </button>
          ))}
        </div>
        <select aria-label="Filter kamera" value={camera} onChange={(e) => setCamera(e.target.value)} className={select}>
          <option value="">Semua kamera</option>
          {cameras.map((c) => (
            <option key={c.name} value={c.name}>
              {c.label}
            </option>
          ))}
        </select>
        <select aria-label="Filter objek" value={label} onChange={(e) => setLabel(e.target.value)} className={select}>
          <option value="">Semua objek</option>
          {Object.entries(LABELS).map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
        {!query && (
          <select aria-label="Urutan" value={sort} onChange={(e) => setSort(e.target.value)} className={select}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          aria-pressed={favorites}
          onClick={() => setFavorites((v) => !v)}
          className={`${chip(favorites)} inline-flex items-center gap-1.5`}
        >
          <Star className="size-4" aria-hidden />
          Favorit saja
        </button>
      </div>

      {!open && !deleting && <ActionError error={actionError} />}

      {loading ? (
        <p role="status" className="py-14 text-center text-sm text-ink-muted">
          Memuat objek…
        </p>
      ) : result.error ? (
        <p role="alert" className="py-14 text-center text-sm font-medium text-red-700 dark:text-red-400">
          {result.error}
        </p>
      ) : events.length === 0 ? (
        <p className="py-14 text-center text-sm text-ink-muted">
          Tidak ada objek untuk filter ini. Coba rentang waktu yang lebih panjang.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {events.map((event) => (
            <li key={event.id} className="min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  setOpenId(event.id);
                }}
                className="block w-full overflow-hidden rounded-2xl border border-stone-900/15 bg-chip text-left transition hover:border-amber-600"
              >
                <img
                  src={asset(event.id, "thumbnail.jpg")}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full bg-stone-900/20 object-cover"
                />
                <span className="block space-y-0.5 px-3 py-3">
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <span className="min-w-0 truncate">{title(event)}</span>
                    {event.favorite && <Star className="size-4 shrink-0 fill-current text-amber-700" aria-label="Favorit" />}
                    {event.score !== null && (
                      <span className="ml-auto shrink-0 tabular-nums text-ink-muted">{percent(event.score)}</span>
                    )}
                  </span>
                  <span className="block truncate text-sm text-ink-muted">{cameraLabel(event.camera)}</span>
                  <span className="block truncate text-sm tabular-nums text-ink-muted">{wibDateTime(event.start)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {canLoadMore && (
        <div className="text-center">
          <button type="button" disabled={loadingMore} onClick={() => void loadMore()} className={`${chip(false)} disabled:opacity-50`}>
            {loadingMore ? "Memuat…" : "Muat lebih banyak"}
          </button>
        </div>
      )}

      {open && !deleting && (
        <EventDialog
          key={open.id}
          event={open}
          camera={cameraLabel(open.camera)}
          error={actionError}
          onClose={() => {
            setActionError(null);
            setOpenId(null);
          }}
          onFavorite={() => void toggleFavorite(open)}
          onDelete={() => {
            setActionError(null);
            setDeleting(open);
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Hapus objek"
        confirmLabel="Hapus"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (busy) return;
          setActionError(null);
          setDeleting(null);
        }}
        body={
          <>
            <p>Hapus objek ini? Klip dan gambarnya ikut terhapus dan tidak bisa dikembalikan.</p>
            <ActionError error={actionError} />
          </>
        }
      />
    </Glass>
  );
}
