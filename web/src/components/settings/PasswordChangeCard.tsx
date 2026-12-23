"use client";

import { useId, useState, type FormEvent } from "react";
import { AlertTriangle, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { Field, ResultNote, SettingsSection, inputCls, primaryButtonCls } from "./fields";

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
    <SettingsSection
      title="Kata sandi admin"
      description="Dipakai untuk membuka Pengaturan dan login dari luar rumah. Mengubahnya tidak memengaruhi token Home Assistant."
    >
      {envPasswordOverride ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-600/40 bg-amber-50 px-4 py-4 text-[15px] leading-relaxed text-ink-soft">
          <AlertTriangle className="mt-1 size-4 shrink-0 text-amber-800" aria-hidden />
          <p>
            Kata sandi saat ini dikunci oleh variabel lingkungan{" "}
            <code className="rounded bg-track px-1.5 py-0.5 font-mono text-sm text-ink">DASHBOARD_PASSWORD</code>{" "}
            (mode pemulihan darurat). Hapus variabel tersebut dari <code className="font-mono text-sm">.env</code>{" "}
            lalu restart server agar kata sandi bisa diubah kembali melalui halaman ini.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="max-w-md space-y-6">
            <Field id={curId} label="Kata sandi saat ini">
              <div className="relative">
                <input
                  id={curId}
                  type={showCurrent ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Kata sandi aktif"
                  className={`${inputCls} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? "Sembunyikan kata sandi saat ini" : "Tampilkan kata sandi saat ini"}
                  className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                >
                  {showCurrent ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
                </button>
              </div>
            </Field>

            <Field id={newId} label="Kata sandi baru (min. 8 karakter)">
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
                  className={`${inputCls} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"}
                  className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-ink-muted hover:bg-track hover:text-ink"
                >
                  {showNew ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
                </button>
              </div>
            </Field>

            <Field id={confirmId} label="Konfirmasi kata sandi baru">
              <input
                id={confirmId}
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi baru"
                className={inputCls}
              />
            </Field>
          </div>

          {feedback && <ResultNote ok={feedback.kind === "success"}>{feedback.text}</ResultNote>}

          <div>
            <button
              type="submit"
              disabled={busy || !currentPassword || !newPassword || !confirmPassword}
              className={primaryButtonCls}
            >
              {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {busy ? "Memperbarui..." : "Ubah Kata Sandi"}
            </button>
          </div>
        </form>
      )}
    </SettingsSection>
  );
}
