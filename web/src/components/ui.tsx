import type { ReactNode } from "react";

export function Glass({ className = "", children }: { className?: string; children: ReactNode }) {
  return <section className={`glass rounded-[28px] p-5 ${className}`}>{children}</section>;
}

export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <header className="mb-4 flex items-center gap-3">
      <h2 className="text-[17px] font-semibold text-ink">{children}</h2>
      {right && <div className="ml-auto">{right}</div>}
    </header>
  );
}

export function Toggle({
  on,
  onChange,
  label,
  disabled = false,
}: {
  on: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40 ${
        on
          ? "bg-amber-500 shadow-sm"
          : "border border-stone-900/15 bg-stone-300/80"
      }`}
    >
      <span
        className={`absolute top-1 size-5 rounded-full bg-white shadow-sm transition-all duration-200 ${
          on ? "left-[23px]" : "left-1"
        }`}
      />
    </button>
  );
}

export function Dot({ ok }: { ok: boolean }) {
  return <span className={`inline-block size-2.5 rounded-full ${ok ? "bg-emerald-600" : "bg-red-600"}`} aria-hidden />;
}

export function Unavailable({ text = "Belum terhubung" }: { text?: string }) {
  return <p className="text-sm text-ink-muted">{text}</p>;
}
