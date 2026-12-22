"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, FileVideo, Pencil, Play, RefreshCw, Scissors, Trash2, X } from "lucide-react";
import { EXPORT_NAME_MAX, mapExports, validateExportRange, type ExportItem } from "@/lib/cctv/export";
import { wibDate, wibTime, wibToEpoch } from "@/lib/cctv/timeline";
import type { CctvStatus } from "@/lib/cctv/types";
import { useNow } from "@/lib/format";
import { Glass } from "../ui";
import { ConfirmDialog, Modal } from "./ConfirmDialog";

const POLL_MS = 5000;
// Baris ekspor baru bisa belum ada tepat setelah dibuat.
const RECHECK_MS = 3000;

const pill =
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${pill} justify-center bg-amber-500 text-white enabled:hover:bg-amber-600`;
const secondary = `${pill} bg-track text-ink enabled:hover:bg-track-strong`;
const action =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-track text-ink transition hover:bg-track-strong";
const field = "min-h-11 w-full rounded-full border border-stone-900/12 bg-chip px-4 text-sm font-medium text-ink";
const label = "flex min-w-0 flex-col gap-1.5 text-xs font-medium text-ink-soft";
const errorText = "text-sm font-medium text-red-700 dark:text-red-400";

const renameButtonId = (id: string) => `export-rename-${id}`;

const fileUrl = (file: string) => `/api/cctv/frigate/exports/${encodeURIComponent(file)}`;

const fmtWhen = (seconds: number) =>
  `${new Date(seconds * 1000).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Jakarta" })} WIB`;

/** Nilai input datetime-local dalam WIB, apa pun zona waktu browser. */
const toInput = (param: string | null) =>
  param && /^\d{1,11}$/.test(param) ? `${wibDate(Number(param))}T${wibTime(Number(param))}` : "";

const fromInput = (value: string) => {
  const [date, time] = value.split("T");
  return time ? wibToEpoch(date, time) : null;
};

async function send(url: string, init: RequestInit): Promise<{ text: string; status: number } | null> {
  try {
    const res = await fetch(url, init);
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return { text: body?.error ?? `Permintaan gagal (${res.status})`, status: res.status };
  } catch {
    return { text: "Tidak dapat terhubung ke server", status: 0 };
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

type Camera = { name: string; label: string };

function ExportForm({ cameras, running, onCreated }: { cameras: Camera[]; running: number; onCreated: () => void }) {
  const query = useSearchParams();
  const now = useNow();
  const [selected, setSelected] = useState(query.get("cam"));
  const [from, setFrom] = useState(() => toInput(query.get("start")));
  const [to, setTo] = useState(() => toInput(query.get("end")));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const camera = cameras.find((c) => c.name === selected)?.name ?? cameras[0]?.name;
  const start = fromInput(from);
  const end = fromInput(to);
  const check = (nowSec: number) =>
    start === null || end === null ? null : validateExportRange({ start, end, now: nowSec, running });
  const range = now ? check(Math.floor(now.getTime() / 1000)) : null;
  // Sukses didahulukan: daftar yang bertambah bisa langsung memunculkan galat batas ekspor.
  const rangeError = range && !range.ok && (!message || message.error) ? range.error : null;
  const feedback = rangeError ?? message?.text;

  const edit = (set: (value: string) => void) => (value: string) => {
    setMessage(null);
    set(value);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !camera || !check(Math.floor(Date.now() / 1000))?.ok) return;
    setBusy(true);
    setMessage(null);
    const failed = await send(
      "/api/cctv/exports",
      json("POST", { camera, start, end, name: name.trim() || undefined }),
    );
    setBusy(false);
    setMessage(failed ? { text: failed.text, error: true } : { text: "Ekspor dimulai.", error: false });
    if (!failed) {
      setName("");
      onCreated();
    }
  };

  const timeInput = (text: string, value: string, set: (value: string) => void) => (
    <label className={label}>
      {text}
      <input
        type="datetime-local"
        step={1}
        required
        value={value}
        onChange={(e) => edit(set)(e.target.value)}
        className={`${field} tabular-nums`}
      />
    </label>
  );

  return (
    <Glass className="space-y-4">
      <h2 className="text-[17px] font-semibold text-ink">Ekspor Baru</h2>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>
            Kamera
            <select value={camera} onChange={(e) => edit(setSelected)(e.target.value)} className={field}>
              {cameras.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {timeInput("Mulai (WIB)", from, setFrom)}
          {timeInput("Selesai (WIB)", to, setTo)}
          <label className={label}>
            Nama (opsional)
            <input type="text" value={name} maxLength={EXPORT_NAME_MAX} onChange={(e) => edit(setName)(e.target.value)} className={field} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !range?.ok} className={primary}>
            <Scissors className="size-4" aria-hidden />
            {busy ? "Memproses…" : "Buat Ekspor"}
          </button>
          <p role="status" className={rangeError || message?.error ? errorText : "text-sm text-ink-muted"}>
            {feedback}
          </p>
        </div>
      </form>
    </Glass>
  );
}

function RenameForm({ item, onDone, onCancel }: { item: ExportItem; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(item.name.slice(0, EXPORT_NAME_MAX));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    const failed = await send(`/api/cctv/exports/${item.id}`, json("PATCH", { name: name.trim() }));
    setBusy(false);
    if (failed) setError(failed.text);
    else onDone();
  };

  return (
    <form
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="text"
        autoFocus
        aria-label={`Nama baru untuk ${item.name}`}
        value={name}
        maxLength={EXPORT_NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        className={`${field} sm:max-w-xs`}
      />
      <button type="submit" disabled={busy || !name.trim()} className={primary}>
        Simpan
      </button>
      <button type="button" onClick={onCancel} className={secondary}>
        Batal
      </button>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </form>
  );
}

function PlayerDialog({ item, file, onClose }: { item: ExportItem; file: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  const titleId = useId();

  return (
    <Modal labelledBy={titleId} onClose={onClose} className="max-w-3xl">
      <header className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 id={titleId} className="min-w-0 truncate text-base font-semibold text-ink">
          {item.name}
        </h2>
        <button type="button" onClick={onClose} aria-label="Tutup pemutar ekspor" className={action}>
          <X className="size-5" aria-hidden />
        </button>
      </header>
      {failed ? (
        <p role="status" className="bg-black/90 px-5 py-14 text-center text-sm text-white">
          Video tidak dapat diputar
        </p>
      ) : (
        <video
          controls
          autoPlay
          playsInline
          preload="metadata"
          src={fileUrl(file)}
          onError={() => setFailed(true)}
          className="aspect-video w-full bg-black"
        />
      )}
    </Modal>
  );
}

type Result = { items: ExportItem[] | null; error: string | null };

export function ExportTab({ status }: { status: CctvStatus }) {
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result>({ items: null, error: null });
  const [recheck, setRecheck] = useState(0);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [playing, setPlaying] = useState<ExportItem | null>(null);
  const [deleting, setDeleting] = useState<ExportItem | null>(null);
  const [deleteError, setDeleteError] = useState<{ text: string; status: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadingRef = useRef(false);

  const cameras = status.cameras.flatMap((c) => (c.frigate ? [{ name: c.frigate, label: c.label }] : []));
  const cameraLabel = (name: string) => cameras.find((c) => c.name === name)?.label ?? name;
  const items = result.items ?? [];
  const running = items.filter((i) => i.inProgress).length;
  const refresh = () => setReload((v) => v + 1);
  const closeRename = (id: string) => {
    setRenaming(null);
    // Tombolnya baru terpasang lagi setelah render.
    requestAnimationFrame(() => document.getElementById(renameButtonId(id))?.focus());
  };

  useEffect(() => {
    const controller = new AbortController();
    loadingRef.current = true;
    fetch("/api/cctv/frigate/api/exports", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Gagal memuat ekspor (${res.status})`);
        setResult({ items: mapExports(await res.json()), error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const error = err instanceof Error ? err.message : "Gagal memuat ekspor";
        // Daftar lama dipertahankan agar polling tidak berhenti karena satu kegagalan.
        setResult((r) => ({ items: r.items, error }));
      })
      .finally(() => {
        // Muatan yang dibatalkan sudah diganti muatan baru.
        if (!controller.signal.aborted) loadingRef.current = false;
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (running === 0) return;
    const timer = setInterval(() => {
      // Muatan yang masih berjalan tidak dibatalkan oleh tick berikutnya.
      if (!document.hidden && !loadingRef.current) setReload((v) => v + 1);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (recheck === 0) return;
    const timer = setTimeout(() => setReload((v) => v + 1), RECHECK_MS);
    return () => clearTimeout(timer);
  }, [recheck]);

  const confirmDelete = async () => {
    if (busy || !deleting) return;
    setBusy(true);
    setDeleteError(null);
    const failed = await send(`/api/cctv/exports/${deleting.id}`, { method: "DELETE" });
    setBusy(false);
    // 404: sudah terhapus di tempat lain.
    if (failed && failed.status !== 404) {
      setDeleteError(failed);
      return;
    }
    const { id } = deleting;
    setResult((r) => ({ ...r, items: r.items?.filter((i) => i.id !== id) ?? null }));
    setDeleting(null);
    // Tombol pemicu sudah hilang, jadi fokus dipindahkan ke judul daftar.
    requestAnimationFrame(() => headingRef.current?.focus());
    refresh();
  };

  if (cameras.length === 0) {
    return (
      <Glass className="py-14 text-center">
        <p className="text-sm text-ink-muted">Belum ada kamera Frigate di Perangkat.</p>
      </Glass>
    );
  }

  return (
    <div className="space-y-5">
      <ExportForm
        cameras={cameras}
        running={running}
        onCreated={() => {
          refresh();
          setRecheck((v) => v + 1);
        }}
      />

      <Glass className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 ref={headingRef} tabIndex={-1} className="text-[17px] font-semibold text-ink">
            Daftar Ekspor
          </h2>
          <button type="button" onClick={refresh} className={secondary}>
            <RefreshCw className="size-4" aria-hidden />
            Muat Ulang
          </button>
        </div>

        {result.error && (
          <p role="alert" className={errorText}>
            {result.error}
          </p>
        )}

        {result.items === null ? (
          !result.error && (
            <p role="status" className="py-10 text-center text-sm text-ink-muted">
              Memuat ekspor…
            </p>
          )
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-900/15 py-10 text-center">
            <FileVideo className="mx-auto size-7 text-ink-muted" aria-hidden />
            <p className="mt-2 text-sm font-medium text-ink">Belum ada file ekspor.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="rounded-2xl border border-stone-900/10 bg-chip px-4 py-3">
                {renaming === item.id ? (
                  <RenameForm
                    item={item}
                    onCancel={() => closeRename(item.id)}
                    onDone={() => {
                      closeRename(item.id);
                      refresh();
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="mr-auto min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                      <p className="text-xs tabular-nums text-ink-muted">
                        {cameraLabel(item.camera)}
                        {item.date !== null && ` · ${fmtWhen(item.date)}`}
                      </p>
                      <p className="text-xs font-medium text-ink-soft">
                        {item.inProgress ? "Sedang diproses…" : "Selesai"}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {!item.inProgress && item.file && (
                        <>
                          <button type="button" onClick={() => setPlaying(item)} aria-label={`Putar: ${item.name}`} title="Putar" className={action}>
                            <Play className="size-4" aria-hidden />
                          </button>
                          <a href={fileUrl(item.file)} download={item.file} aria-label={`Unduh: ${item.name}`} title="Unduh" className={action}>
                            <Download className="size-4" aria-hidden />
                          </a>
                        </>
                      )}
                      <button type="button" id={renameButtonId(item.id)} onClick={() => setRenaming(item.id)} aria-label={`Ganti nama: ${item.name}`} title="Ganti nama" className={action}>
                        <Pencil className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleting(item);
                        }}
                        aria-label={`Hapus: ${item.name}`}
                        title="Hapus"
                        className={action}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Glass>

      {playing?.file && <PlayerDialog item={playing} file={playing.file} onClose={() => setPlaying(null)} />}

      <ConfirmDialog
        open={deleting !== null}
        title="Hapus ekspor"
        confirmLabel="Hapus"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!busy) setDeleting(null);
        }}
        body={
          <>
            <p>Hapus file ekspor ini? Tidak bisa dikembalikan.</p>
            {deleteError && (
              <p role="alert" className="font-medium text-red-700 dark:text-red-400">
                {deleteError.text}
              </p>
            )}
            {deleteError?.status === 403 && (
              <Link href="/pengaturan" className="inline-flex min-h-11 items-center font-semibold text-amber-700 underline dark:text-amber-500">
                Buka kunci di Pengaturan
              </Link>
            )}
          </>
        }
      />
    </div>
  );
}
