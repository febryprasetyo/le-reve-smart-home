"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  CircleAlert,
  CloudRain,
  Lightbulb,
  LogOut,
  PersonStanding,
  ScanEye,
  Settings,
  Siren,
  User,
  WifiOff,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { useHassContext } from "@/hooks/HassProvider";
import { useWeather } from "@/hooks/useWeather";
import { mapReview, REVIEW_CHANGED, type ReviewItem } from "@/lib/cctv/review";
import { camerasFromDevices } from "@/lib/cctv/cameras";
import type { DeviceItem } from "@/lib/config-schema";
import { useNow } from "@/lib/format";
import { deriveNotices, formatAgo, type Notice, type NoticeKind } from "@/lib/notices";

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

const NOTICE_STYLE: Record<NoticeKind | "cctv", { icon: LucideIcon; tone: string }> = {
  error: { icon: CircleAlert, tone: "text-red-700 bg-red-500/15" },
  alarm: { icon: Siren, tone: "text-red-700 bg-red-500/15" },
  cctv: { icon: ScanEye, tone: "text-red-700 bg-red-500/15" },
  network: { icon: WifiOff, tone: "text-red-700 bg-red-500/15" },
  person: { icon: PersonStanding, tone: "text-sky-700 bg-sky-500/15" },
  rain: { icon: CloudRain, tone: "text-sky-700 bg-sky-500/15" },
  light: { icon: Lightbulb, tone: "text-amber-700 bg-amber-500/20" },
  power: { icon: Zap, tone: "text-amber-700 bg-amber-500/20" },
};

type MenuNotice = Omit<Notice, "kind"> & { kind: NoticeKind | "cctv" };

const CCTV_REFRESH_MS = 60_000;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Peringatan Frigate yang belum dilihat; kosong bila permintaan gagal. */
function useCctvAlerts(enabled: boolean, devices: DeviceItem[] | undefined): MenuNotice[] {
  const [notices, setNotices] = useState<MenuNotice[]>([]);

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
      setNotices(
        items.map((item) => ({
          id: `cctv-${item.id}`,
          kind: "cctv" as const,
          title: `Peringatan di ${cameras.find((c) => c.frigate === item.camera)?.label ?? item.camera}`,
          body: item.labels.join(", ") || "Gerakan",
          at: item.start * 1000,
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

/** Gangguan koneksi beserta waktu mulainya, supaya gangguan berikutnya dihitung sebagai notifikasi baru. */
function useErrorNotice(message: string | null): MenuNotice | null {
  const [since, setSince] = useState<number | null>(null);
  const failing = message !== null;
  useEffect(() => {
    const t = setTimeout(() => setSince(failing ? Date.now() : null), 0);
    return () => clearTimeout(t);
  }, [failing]);
  if (!message || since === null) return null;
  return { id: `ha-error-${since}`, kind: "error", title: "Koneksi terganggu", body: message, at: since, href: "/pengaturan" };
}

const READ_KEY = "lereve-notices-read";
const READ_LIMIT = 200;

/** Notifikasi yang sudah dibaca, diingat per browser. */
function useReadNotices() {
  const [read, setRead] = useState<ReadonlySet<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
      return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
    } catch {
      return new Set();
    }
  });
  const markRead = (ids: string[]) => {
    const next = [...new Set([...read, ...ids])].slice(-READ_LIMIT);
    setRead(new Set(next));
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(next));
    } catch {
      // Penyimpanan browser diblokir: status dibaca hanya berlaku sampai halaman dimuat ulang.
    }
  };
  return { read, markRead };
}

export function NotificationMenu({ haError }: { haError: string | null }) {
  const [open, setOpen] = useState(false);
  const { read, markRead } = useReadNotices();
  const { rootRef, buttonRef } = useDismiss(open, () => setOpen(false));
  const panelId = useId();
  const { config } = useConfig();
  const { states } = useHassContext();
  const { data: weather } = useWeather();
  const now = useNow(30_000)?.getTime() ?? null;
  const errorNotice = useErrorNotice(haError);
  const cctvEnabled = Boolean(config?.frigateConfigured && config.modules.frigateEvents);
  const alerts = useCctvAlerts(cctvEnabled, config?.devices);

  const home =
    config && now !== null ? deriveNotices({ config, states, rainAlert: weather?.rainAlert ?? null, now }) : [];
  // Alarm dan gangguan koneksi selalu di atas, lalu yang tanpa waktu mulai, sisanya dari yang terbaru.
  const urgent = (n: MenuNotice) => Number(n.kind === "alarm" || n.kind === "error");
  const notices: MenuNotice[] = [...(errorNotice ? [errorNotice] : []), ...home, ...alerts].sort(
    (x, y) => urgent(y) - urgent(x) || (y.at ?? Infinity) - (x.at ?? Infinity) || 0,
  );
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
          <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-[18px] text-on-media ring-2 ring-[var(--chip)]">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <Panel id={panelId} label="Notifikasi">
          <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Notifikasi</h2>
              {notices.length > 0 && (
                <p className="text-xs text-ink-muted">{unread ? `${unread} belum dibaca` : "Semua sudah dibaca"}</p>
              )}
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead(notices.map((n) => n.id))}
                className="min-h-11 rounded-full px-3 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/15 dark:text-amber-500"
              >
                Tandai semua dibaca
              </button>
            )}
          </header>
          {notices.length === 0 ? (
            <div className="px-5 pb-5 text-sm leading-relaxed text-ink-muted">
              {config?.haConfigured ? (
                <p>Tidak ada yang perlu diperhatikan saat ini.</p>
              ) : (
                <>
                  <p>Belum ada notifikasi. Hubungkan Home Assistant untuk memantau lampu, listrik, alarm, dan jaringan.</p>
                  <Link
                    href="/pengaturan"
                    onClick={() => setOpen(false)}
                    className="mt-2 inline-flex min-h-11 items-center font-semibold text-amber-700 underline underline-offset-4"
                  >
                    Buka Pengaturan
                  </Link>
                </>
              )}
            </div>
          ) : (
            <ul className="max-h-[min(24rem,60dvh)] space-y-1 overflow-y-auto px-2 pb-2">
              {notices.map((n) => {
                const isUnread = !read.has(n.id);
                const { icon: Icon, tone } = NOTICE_STYLE[n.kind];
                return (
                  <li key={n.id}>
                    <Link
                      href={n.href}
                      onClick={() => {
                        markRead([n.id]);
                        setOpen(false);
                      }}
                      className={`flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-track ${isUnread ? "bg-amber-500/[0.07]" : ""}`}
                    >
                      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${tone}`}>
                        <Icon className="size-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm leading-snug text-ink ${isUnread ? "font-semibold" : "font-medium"}`}>
                          {n.title}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-ink-muted">{n.body}</span>
                        {n.at !== null && now !== null && (
                          <span className="mt-0.5 block text-xs text-ink-muted">{formatAgo(n.at, now)}</span>
                        )}
                      </span>
                      {isUnread && (
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-amber-600">
                          <span className="sr-only">Belum dibaca</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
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
