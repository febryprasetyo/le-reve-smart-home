"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, Eye, EyeOff, LoaderCircle, LockKeyhole, X } from "lucide-react";

export interface PasswordUnlockDialogProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: (expiresAt?: string) => void;
  authConfigured?: boolean;
  title?: string;
  description?: string;
}

export function PasswordUnlockDialog(props: PasswordUnlockDialogProps) {
  if (!props.open) return null;
  return <PasswordUnlockDialogInner {...props} />;
}

function PasswordUnlockDialogInner({
  onClose,
  onUnlocked,
  authConfigured = true,
  title = "Buka Kunci Pengaturan",
  description = "Masukkan kata sandi admin untuk mengubah konfigurasi, menguji koneksi, dan mengelola perangkat.",
}: PasswordUnlockDialogProps) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverUnconfigured, setServerUnconfigured] = useState(false);

  const titleId = useId();
  const descId = useId();
  const inputId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const isUnconfigured = !authConfigured || serverUnconfigured;

  useEffect(() => {
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const timer = window.setTimeout(() => {
      if (authConfigured) {
        inputRef.current?.focus();
      }
    }, 20);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
      prevFocusRef.current?.focus();
    };
  }, [onClose, authConfigured]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password || busy || isUnconfigured) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        expiresAt?: string;
        error?: string;
      };
      if (res.ok && body.ok) {
        setPassword("");
        onUnlocked(body.expiresAt);
        return;
      }
      if (res.status === 401) {
        setError(body.error ?? "Kata sandi salah. Periksa kembali kata sandi admin Anda.");
      } else if (res.status === 429) {
        setError(body.error ?? "Terlalu banyak percobaan gagal. Tunggu 15 menit sebelum mencoba lagi.");
      } else if (res.status === 503) {
        setServerUnconfigured(true);
        setError(
          body.error ??
            "Kata sandi admin belum dibuat. Buka /setup dari jaringan lokal untuk membuatnya."
        );
      } else {
        setError(body.error ?? "Gagal membuka kunci pengaturan. Silakan coba lagi.");
      }
      setPassword("");
      inputRef.current?.focus();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="menu-panel w-full max-w-md rounded-[28px] p-6 text-ink sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800">
              <LockKeyhole className="size-5" aria-hidden />
            </span>
            <div>
              <h2 id={titleId} className="text-lg font-semibold leading-tight text-ink">
                {title}
              </h2>
              <p id={descId} className="mt-1 text-sm text-ink-muted">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="grid size-11 shrink-0 place-items-center rounded-2xl text-ink-muted transition hover:bg-track hover:text-ink"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {isUnconfigured ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-amber-600/30 bg-amber-50/90 p-4 text-sm text-ink-soft">
            <p className="flex items-center gap-2 font-semibold text-amber-800">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              Kata sandi admin belum dibuat
            </p>
            <p>
              Buat kata sandi admin terlebih dahulu melalui Setup Wizard dari jaringan lokal (LAN).
              Sebagai alternatif darurat, Anda juga dapat mengisi{" "}
              <code className="rounded bg-track px-1.5 py-0.5 font-mono text-xs text-ink">DASHBOARD_PASSWORD</code>{" "}
              di berkas <code className="rounded bg-track px-1.5 py-0.5 font-mono text-xs text-ink">.env</code>.
            </p>
            {error && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {error}
              </p>
            )}
            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <Link
                href="/setup"
                onClick={onClose}
                className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700"
              >
                Buat Kata Sandi di Setup Wizard
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="flex h-11 items-center justify-center rounded-2xl bg-track px-4 text-sm font-semibold text-ink transition hover:bg-track-strong"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor={inputId} className="block text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Kata sandi dashboard
              </label>
              <div className="relative">
                <LockKeyhole
                  className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-ink-muted"
                  aria-hidden
                />
                <input
                  ref={inputRef}
                  id={inputId}
                  name="dashboard-password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  placeholder="Masukkan kata sandi admin"
                  className="h-12 w-full rounded-2xl border border-stone-900/15 bg-chip pl-11 pr-12 text-[15px] text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
                />
                <button
                  type="button"
                  onClick={() => setShow((prev) => !prev)}
                  aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-ink-muted transition hover:bg-track hover:text-ink"
                >
                  {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
                </button>
              </div>
            </div>

            {error && (
              <p
                id={errorId}
                role="alert"
                className="rounded-xl border border-red-600/25 bg-red-50/90 px-3.5 py-2.5 text-sm font-medium text-red-700"
              >
                {error}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="flex h-11 items-center justify-center rounded-2xl border border-stone-900/15 bg-chip px-5 text-sm font-semibold text-ink-soft transition hover:bg-track"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy || !password}
                className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-amber-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
              >
                {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                {busy ? "Memeriksa..." : "Buka Kunci"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
