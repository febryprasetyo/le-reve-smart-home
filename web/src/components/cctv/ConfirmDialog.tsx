"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Dialog modal di atas <dialog> bawaan (fokus terkurung). Fokus awal pada tombol pertama,
 * Escape menutup, dan fokus kembali ke pemicu.
 */
export function Modal({
  labelledBy,
  className = "",
  onClose,
  children,
}: {
  labelledBy: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`menu-panel m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-auto rounded-[28px] p-0 text-ink backdrop:bg-black/65 ${className}`}
    >
      {children}
    </dialog>
  );
}

type ConfirmProps = {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog(props: ConfirmProps) {
  return props.open ? <ConfirmContent {...props} /> : null;
}

function ConfirmContent({ title, body, confirmLabel, busy, onConfirm, onCancel }: ConfirmProps) {
  const titleId = useId();
  return (
    <Modal labelledBy={titleId} onClose={onCancel} className="max-w-md">
      <div className="space-y-4 p-6">
        <h2 id={titleId} className="text-lg font-semibold text-ink">
          {title}
        </h2>
        <div className="space-y-3 text-sm text-ink-soft">{body}</div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-full bg-track px-5 text-sm font-semibold text-ink transition hover:bg-track-strong"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            // aria-disabled menjaga fokus tetap di dialog, sehingga Escape tidak menutupnya paksa.
            aria-disabled={busy}
            className="min-h-11 rounded-full bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-700 aria-disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
