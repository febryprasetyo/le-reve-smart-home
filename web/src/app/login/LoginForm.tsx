"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";

/** Hanya izinkan tujuan internal ("/cctv"), bukan URL luar ("//situs-lain.com"). */
function safeNext(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? "/";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export function LoginForm() {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        window.location.replace(safeNext());
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? "Gagal masuk. Coba lagi.");
      setPassword("");
    } catch {
      setError("Tidak dapat terhubung ke server.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="mt-7 space-y-3 text-left">
      <label htmlFor="password" className="block text-xs font-semibold text-ink-soft">
        Kata sandi
      </label>
      <div className="relative">
        <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-ink-muted" aria-hidden />
        <input
          id="password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
          className="h-12 w-full rounded-2xl border border-stone-900/15 bg-chip pl-11 pr-12 text-[15px] text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
          placeholder="Masukkan kata sandi"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-ink-muted transition hover:bg-track hover:text-ink"
        >
          {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
        </button>
      </div>

      {error && (
        <p id="login-error" role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !password}
        className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 text-[15px] font-semibold text-white shadow-sm transition hover:bg-amber-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {busy ? "Memeriksa..." : "Masuk"}
      </button>
    </form>
  );
}
