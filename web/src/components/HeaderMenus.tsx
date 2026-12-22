"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  CircleAlert,
  CloudRain,
  Lightbulb,
  LogOut,
  RefreshCw,
  ScanEye,
  Settings,
  User,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { mapReview, REVIEW_CHANGED, type ReviewItem } from "@/lib/cctv/review";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import type { DeviceItem } from "@/lib/config-schema";

/** Tutup menu saat klik di luar atau tekan Escape (fokus kembali ke tombol pemicu). */
function useDismiss(open: boolean, close: () => void) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return { rootRef, buttonRef };
}

function Panel({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div
      id={id}
      role="dialog"
      aria-label={label}
      className="menu-panel absolute right-0 top-full z-50 mt-2 w-[22rem] overflow-hidden rounded-3xl max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)] max-sm:mt-0 max-sm:w-auto"
    >
      {children}
    </div>
  );
}

const triggerClass =
  "relative grid size-10 shrink-0 place-items-center rounded-full border border-stone-900/10 bg-chip text-ink shadow-xs transition hover:bg-white active:scale-95 lg:size-12";

/* ------------------------------ Notifikasi ------------------------------ */

type Notice = { id: string; icon: LucideIcon; tone: string; title: string; body: string; minutesAgo: number; href?: string };

const CCTV_REFRESH_MS = 60_000;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Peringatan Frigate yang belum dilihat; kosong bila permintaan gagal. */
function useCctvAlerts(enabled: boolean, devices: DeviceItem[] | undefined): Notice[] {
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let latest = 0;
    const load = async () => {
      if (document.hidden) return;
      const request = ++latest;
      let items: ReviewItem[] = [];
      try {
        items = mapReview(await getJson("/api/cctv/frigate/api/review?reviewed=0&severity=alert&limit=20"));
      } catch {
        // Frigate tidak terjangkau: tidak ada peringatan.
      }
      // Respons lama tidak boleh menimpa yang lebih baru.
      if (!alive || request !== latest) return;
      const cameras = camerasFromDevices(devices ?? []);
      const now = Date.now();
      setNotices(
        items.map((item) => ({
          id: `cctv-${item.id}`,
          icon: ScanEye,
          tone: "text-red-700 bg-red-500/15",
          title: `Peringatan di ${cameras.find((c) => c.frigate === item.camera)?.label ?? item.camera}`,
          body: item.labels.join(", ") || "Gerakan",
          minutesAgo: Math.max(0, Math.round((now - item.start * 1000) / 60_000)),
          href: "/cctv?tab=review",
        })),
      );
    };
    void load();
    const timer = setInterval(load, CCTV_REFRESH_MS);
    window.addEventListener(REVIEW_CHANGED, load);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener(REVIEW_CHANGED, load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [enabled, devices]);

  return enabled ? notices : [];
}

// Data contoh sampai notifikasi Home Assistant (persistent_notification / automasi) disambungkan.
const DEMO_NOTICES: Notice[] = [
  { id: "motion", icon: ScanEye, tone: "text-sky-700 bg-sky-500/15", title: "Gerakan terdeteksi di Carport", body: "Manusia terdeteksi · keyakinan 92%", minutesAgo: 22 },
  { id: "rain", icon: CloudRain, tone: "text-sky-700 bg-sky-500/15", title: "Waspada hujan sore ini", body: "Cek jemuran dan barang di teras", minutesAgo: 64 },
  { id: "lamp", icon: Lightbulb, tone: "text-amber-700 bg-amber-500/20", title: "Lampu Teras menyala 6 jam", body: "Menyala sejak 18:00, belum dimatikan", minutesAgo: 180 },
  { id: "power", icon: Zap, tone: "text-amber-700 bg-amber-500/20", title: "Pemakaian listrik tinggi", body: "Mencapai 1.840 W, di atas rata-rata", minutesAgo: 300 },
  { id: "wifi", icon: Wifi, tone: "text-emerald-700 bg-emerald-500/15", title: "Perangkat baru di Wi-Fi", body: "9 perangkat terhubung ke MikroTik", minutesAgo: 720 },
  { id: "update", icon: RefreshCw, tone: "text-ink-soft bg-track", title: "Home Assistant diperbarui", body: "Versi 2026.12 terpasang", minutesAgo: 1500 },
];

function ago(min: number): string {
  if (min < 60) return `${min} mnt lalu`;
  if (min < 1440) return `${Math.round(min / 60)} jam lalu`;
  return "Kemarin";
}

export function NotificationMenu({ haError }: { haError: string | null }) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<Set<string>>(() => new Set(["wifi", "update"]));
  const { rootRef, buttonRef } = useDismiss(open, () => setOpen(false));
  const panelId = useId();
  const { config } = useConfig();
  const alerts = useCctvAlerts(
    Boolean(config?.frigateConfigured && config.modules.frigateEvents),
    config?.devices,
  );

  const notices: Notice[] = [
    ...(haError
      ? [{ id: "ha-error", icon: CircleAlert, tone: "text-red-700 bg-red-500/15", title: "Koneksi Home Assistant", body: haError, minutesAgo: 0 }]
      : []),
    ...alerts,
    ...DEMO_NOTICES,
  ];
  const unread = notices.filter((n) => !read.has(n.id)).length;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
        aria-expanded={open}
        aria-controls={panelId}
        className={triggerClass}
      >
        <Bell className="size-[18px] lg:size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-[18px] text-white ring-2 ring-[var(--chip)]">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <Panel id={panelId} label="Notifikasi">
          <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Notifikasi</h2>
              <p className="text-[11px] text-ink-muted">{alerts.length ? "Peringatan CCTV dan data contoh" : "Data contoh"}</p>
            </div>
            <button
              type="button"
              disabled={unread === 0}
              onClick={() => setRead(new Set(notices.map((n) => n.id)))}
              className="rounded-full px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/15 disabled:text-ink-muted disabled:hover:bg-transparent dark:text-amber-500"
            >
              Tandai semua dibaca
            </button>
          </header>
          <ul className="max-h-[min(24rem,60dvh)] overflow-y-auto px-2 pb-2">
            {notices.map((n) => {
              const isUnread = !read.has(n.id);
              const Icon = n.icon;
              const rowClass = `flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-track ${isUnread ? "bg-amber-500/[0.07]" : ""}`;
              const markRead = () => setRead((r) => new Set(r).add(n.id));
              const content = (
                <>
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${n.tone}`}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm leading-tight text-ink ${isUnread ? "font-semibold" : "font-medium"}`}>
                      {n.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-muted">{n.body}</span>
                    <span className="mt-0.5 block text-[11px] text-ink-muted">{n.minutesAgo ? ago(n.minutesAgo) : "Baru saja"}</span>
                  </span>
                  {isUnread && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-amber-600" aria-label="Belum dibaca" />}
                </>
              );
              return (
                <li key={n.id}>
                  {n.href ? (
                    <Link
                      href={n.href}
                      onClick={() => {
                        markRead();
                        setOpen(false);
                      }}
                      className={rowClass}
                    >
                      {content}
                    </Link>
                  ) : (
                    <button type="button" onClick={markRead} className={rowClass}>
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/* -------------------------------- Profil -------------------------------- */

export function ProfileMenu({ remote, onLogout }: { remote: boolean; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const { rootRef, buttonRef } = useDismiss(open, () => setOpen(false));
  const panelId = useId();
  const item =
    "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium text-ink transition hover:bg-track";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Profil"
        aria-expanded={open}
        aria-controls={panelId}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-xs transition active:scale-95 lg:size-12"
      >
        <User className="size-[18px] lg:size-5" aria-hidden />
      </button>

      {open && (
        <Panel id={panelId} label="Profil">
          <div className="flex items-center gap-3 border-b border-stone-900/10 px-5 py-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white">
              <User className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">Keluarga</p>
              <p className="truncate text-xs text-ink-muted">
                {remote ? "Masuk dari luar rumah" : "Terhubung di jaringan rumah"}
              </p>
            </div>
          </div>
          <div className="p-2">
            <Link href="/pengaturan" onClick={() => setOpen(false)} className={item}>
              <Settings className="size-[18px] text-ink-soft" aria-hidden />
              Pengaturan
            </Link>
            <div className="my-1 border-t border-stone-900/10" />
            <button type="button" onClick={onLogout} className={`${item} text-red-700 dark:text-red-400`}>
              <LogOut className="size-[18px]" aria-hidden />
              Keluar
            </button>
          </div>
        </Panel>
      )}
    </div>
  );
}
