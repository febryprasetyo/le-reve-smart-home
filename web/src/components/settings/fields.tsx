import type { ReactNode } from "react";
import { Glass } from "../ui";

export const inputCls =
  "h-12 w-full rounded-xl border border-stone-900/25 bg-chip px-4 text-[15px] text-ink outline-none transition placeholder:text-ink-muted focus:border-amber-600 focus:ring-2 focus:ring-amber-500/30 disabled:opacity-50";

const buttonBase =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-50";

export const primaryButtonCls = `${buttonBase} bg-amber-600 text-white hover:bg-amber-700`;
export const secondaryButtonCls = `${buttonBase} border border-stone-900/20 bg-chip text-ink hover:bg-track`;

/** Satu topik pengaturan per panel: judul, penjelasan singkat, lalu isinya. */
export function SettingsSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Glass className="sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          {description && (
            <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-ink-muted">{description}</p>
          )}
        </div>
        {action}
      </header>
      {children && <div className="mt-6 space-y-6">{children}</div>}
    </Glass>
  );
}

export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && <p className="mt-2 text-sm leading-relaxed text-ink-muted">{hint}</p>}
    </div>
  );
}

/** Hasil tes atau pesan error di dekat tombol pemicunya. */
export function ResultNote({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${
        ok
          ? "border-emerald-600/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950"
          : "border-red-600/30 bg-red-50 text-red-700"
      }`}
    >
      {children}
    </p>
  );
}
