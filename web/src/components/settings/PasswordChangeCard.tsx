"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle } from "lucide-react";

export interface PasswordChangeCardProps {
  envPasswordOverride: boolean;
}

export function PasswordChangeCard({ envPasswordOverride }: PasswordChangeCardProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const curId = useId();
  const newId = useId();
  const confirmId = useId();

  const inputCls =
    "h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 pr-12 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || envPasswordOverride) return;
    setFeedback(null);

    if (newPassword.length < 8) {
      setFeedback({ kind: "error", text: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ kind: "error", text: "Konfirmasi kata sandi baru tidak cocok." });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setFeedback({ kind: "error", text: body.error ?? "Gagal memperbarui kata sandi." });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({
        kind: "success",
        text: "Kata sandi admin berhasil diperbarui. Berlaku untuk Pengaturan dan login jarak jauh.",
      });
    } catch {
      setFeedback({ kind: "error", text: "Tidak dapat terhubung ke server." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-stone-900/10 bg-chip-soft p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800">
          <KeyRound className="size-5" aria-hidden />
        </span>
        <div>
          <h3 className="text-base font-semibold text-ink">Kata Sandi Admin</h3>
          <p className="text-xs text-ink-muted">
            Digunakan untuk membuka kunci Pengaturan dan login saat dashboard diakses dari luar rumah.
            Mengubah kata sandi tidak merusak token Home Assistant yang tersimpan.
          </p>
        </div>
      </div>

      {envPasswordOverride ? (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-600/30 bg-amber-50/90 px-4 py-3 text-sm text-ink-soft">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-800" aria-hidden />
          <p>
            Kata sandi saat ini dikunci oleh variabel lingkungan{" "}
            <code className="rounded bg-track px-1.5 py-0.5 font-mono text-xs text-ink">DASHBOARD_PASSWORD</code>{" "}
            (mode pemulihan darurat). Hapus variabel tersebut dari <code className="font-mono text-xs">.env</code>{" "}
            lalu restart server agar kata sandi bisa diubah kembali melalui halaman ini.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor={curId} className="block text-xs font-semibold text-ink-soft">
                Kata sandi saat ini
              </label>
              <div className="relative">
                <input
                  id={curId}
                  type={showCurrent ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Kata sandi aktif"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? "Sembunyikan kata sandi saat ini" : "Tampilkan kata sandi saat ini"}
                  className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                >
                  {showCurrent ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={newId} className="block text-xs font-semibold text-ink-soft">
                Kata sandi baru (min. 8 karakter)
              </label>
              <div className="relative">
                <input
                  id={newId}
                  type={showNew ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"}
                  className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                >
                  {showNew ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={confirmId} className="block text-xs font-semibold text-ink-soft">
                Konfirmasi kata sandi baru
              </label>
              <input
                id={confirmId}
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi baru"
                className="h-11 w-full rounded-2xl border border-stone-900/15 bg-chip px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30"
              />
            </div>
          </div>

          {feedback && (
            <p
              role={feedback.kind === "error" ? "alert" : "status"}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                feedback.kind === "success"
                  ? "border-emerald-600/25 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/60"
                  : "border-red-600/25 bg-red-50/90 text-red-700"
              }`}
            >
              {feedback.kind === "success" ? (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden />
              ) : (
                <AlertTriangle className="size-4 shrink-0" aria-hidden />
              )}
              {feedback.text}
            </p>
          )}

          <div>
            <button
              type="submit"
              disabled={busy || !currentPassword || !newPassword || !confirmPassword}
              className="inline-flex h-11 items-center gap-2 rounded-2xl bg-amber-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
            >
              {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {busy ? "Memperbarui..." : "Ubah Kata Sandi"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
