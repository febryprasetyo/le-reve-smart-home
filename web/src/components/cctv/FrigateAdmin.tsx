"use client";

import { useState } from "react";
import { LOG_SERVICES, type LogService } from "@/lib/cctv/logs";
import { CardTitle, Glass } from "../ui";
import { ActionError, OFFLINE, readFailure, type Failure } from "./ActionError";
import { ConfirmDialog } from "./ConfirmDialog";
import { chip } from "./styles";

export function LogsCard() {
  const [service, setService] = useState<LogService | null>(null);
  const [lines, setLines] = useState<string[] | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (next: LogService) => {
    if (loading) return;
    setService(next);
    setLoading(true);
    setError(null);
    setLines(null);
    try {
      const res = await fetch(`/api/cctv/logs?service=${next}`, { cache: "no-store" });
      if (res.ok) setLines(((await res.json()) as { lines: string[] }).lines);
      else setError(await readFailure(res, "Log tidak dapat dimuat"));
    } catch {
      setError(OFFLINE);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Glass className="space-y-4">
      <div>
        <h2 className="text-[17px] font-semibold text-ink">Log</h2>
        <p className="mt-1 text-sm text-ink-muted">200 baris terakhir. Kata sandi kamera disamarkan.</p>
      </div>
      <div role="group" aria-label="Layanan" className="flex flex-wrap gap-1.5">
        {LOG_SERVICES.map((s) => (
          <button key={s} type="button" aria-pressed={service === s} disabled={loading} onClick={() => void load(s)} className={chip(service === s)}>
            {s}
          </button>
        ))}
      </div>
      {loading && (
        <p role="status" className="text-sm text-ink-muted">
          Memuat log…
        </p>
      )}
      <ActionError error={error} />
      {lines &&
        (lines.length === 0 ? (
          <p className="text-sm text-ink-muted">Log kosong.</p>
        ) : (
          <pre
            tabIndex={0}
            aria-label={`Log ${service}`}
            className="max-h-96 overflow-auto rounded-xl border border-stone-900/15 bg-chip p-4 font-mono text-[13px] leading-relaxed text-ink"
          >
            {lines.join("\n")}
          </pre>
        ))}
    </Glass>
  );
}

export function RestartCard() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<Failure | null>(null);

  const restart = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/cctv/restart", { method: "POST", headers: { "Content-Type": "application/json" } });
      if (!res.ok) return setError(await readFailure(res, "Gagal memulai ulang"));
      setSent(true);
      setConfirming(false);
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Glass>
      <CardTitle
        right={
          <button
            type="button"
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            className={chip(false)}
          >
            Mulai ulang Frigate
          </button>
        }
      >
        Perawatan
      </CardTitle>
      <p role={sent ? "status" : undefined} className="text-sm text-ink-muted">
        {sent
          ? "Perintah dikirim. Kamera kembali tampil setelah Frigate siap, biasanya sekitar satu menit."
          : "Mulai ulang juga mengembalikan semua saklar ke nilai di file konfigurasi Frigate."}
      </p>
      <ConfirmDialog
        open={confirming}
        title="Mulai ulang Frigate?"
        confirmLabel="Mulai ulang"
        busy={busy}
        onConfirm={() => void restart()}
        onCancel={() => {
          if (!busy) setConfirming(false);
        }}
        body={
          <>
            <p>Semua kamera berhenti merekam dan mendeteksi selama Frigate dimulai ulang.</p>
            <ActionError error={error} />
          </>
        }
      />
    </Glass>
  );
}
