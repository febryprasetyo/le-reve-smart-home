"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check } from "lucide-react";

const WIDTH = 184;
const ITEM_HEIGHT = 44;
const GAP = 8;
const EDGE = 12;

/**
 * Pengganti <select> yang mengikuti tema. Memakai Popover API supaya menu tampil di atas semua kartu
 * dan tidak terpotong; klik di luar dan Escape ditangani browser.
 */
export function OptionMenu({
  label,
  value,
  options,
  disabled = false,
  className = "",
  onSelect,
  children,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  className?: string;
  onSelect: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Menu menempel pada posisi tombol saat dibuka, jadi ditutup bila halaman bergeser.
  useEffect(() => {
    if (!open) return;
    const close = () => menuRef.current?.hidePopover();
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const place = () => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;
    const r = button.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const above = r.top > options.length * ITEM_HEIGHT + 2 * GAP + EDGE;
    menu.style.left = `${Math.max(EDGE, Math.min(r.left, clientWidth - WIDTH - EDGE))}px`;
    menu.style.top = above ? "auto" : `${r.bottom + GAP}px`;
    menu.style.bottom = above ? `${clientHeight - r.top + GAP}px` : "auto";
  };

  const items = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]") ?? [])];

  const onKeyDown = (e: KeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    list.at(next % list.length)?.focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        popoverTarget={id}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        className={className}
      >
        {children}
      </button>
      <div
        ref={menuRef}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onBeforeToggle={(e) => {
          if (e.newState === "open") place();
        }}
        onToggle={(e) => {
          const opened = e.newState === "open";
          setOpen(opened);
          if (opened) (items().find((b) => b.ariaChecked === "true") ?? items()[0])?.focus();
        }}
        onKeyDown={onKeyDown}
        style={{ width: WIDTH }}
        className="menu-panel fixed inset-auto m-0 rounded-3xl p-2"
      >
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              tabIndex={-1}
              onClick={() => {
                menuRef.current?.hidePopover();
                if (!selected) onSelect(o.value);
              }}
              className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 text-left text-sm transition ${
                selected ? "bg-amber-500/20 font-semibold text-amber-900" : "font-medium text-ink hover:bg-track"
              }`}
            >
              {o.label}
              {selected && <Check className="size-4 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>
    </>
  );
}
