"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type KeyboardEvent } from "react";

export const TABS = [
  { key: "live", label: "Live" },
  { key: "review", label: "Review" },
  { key: "explore", label: "Jelajah" },
  { key: "playback", label: "Playback" },
  { key: "export", label: "Ekspor" },
  { key: "settings", label: "Saklar" },
  { key: "system", label: "Sistem" },
] as const;

export type TabKey = (typeof TABS)[number]["key"];

export const tabId = (key: TabKey) => `cctv-tab-${key}`;
export const panelId = (key: TabKey) => `cctv-panel-${key}`;

export function CctvTabs({ active, disabled }: { active: TabKey; disabled: TabKey[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const select = (key: TabKey) => router.replace(`${pathname}?tab=${key}`, { scroll: false });

  // Di HP deretan tab lebih lebar dari layar: tab aktif selalu digulir ke tampilan.
  useEffect(() => {
    document.getElementById(tabId(active))?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);

  // Bila tab terpilih nonaktif, tab aktif pertama tetap bisa dicapai dengan keyboard.
  const focusable = disabled.includes(active) ? TABS.find((t) => !disabled.includes(t.key))?.key : active;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const enabled = TABS.map((t) => t.key).filter((k) => !disabled.includes(k));
    const focused = enabled.findIndex((k) => tabId(k) === document.activeElement?.id);
    const from = focused >= 0 ? focused : enabled.indexOf(active);
    const next = enabled[(from + step + enabled.length) % enabled.length];
    document.getElementById(tabId(next))?.focus();
    select(next);
  };

  return (
    <div
      role="tablist"
      aria-label="Bagian CCTV"
      onKeyDown={onKeyDown}
      className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-stone-900/10 bg-chip p-1 no-scrollbar"
    >
      {TABS.map(({ key, label }) => {
        const selected = key === active;
        const off = disabled.includes(key);
        return (
          <button
            key={key}
            id={tabId(key)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(key)}
            aria-disabled={off}
            disabled={off}
            tabIndex={key === focusable ? 0 : -1}
            onClick={() => select(key)}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              selected ? "bg-amber-500 text-white" : "text-ink-soft enabled:hover:bg-track enabled:hover:text-ink"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
