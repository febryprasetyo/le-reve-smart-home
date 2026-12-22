"use client";

import { useEffect, useState } from "react";
import { useConfig } from "@/hooks/ConfigProvider";
import type { Hass } from "@/hooks/useHass";
import { ThemeToggle } from "./ThemeToggle";
import { BrandMark } from "./BrandMark";
import { NotificationMenu, ProfileMenu } from "./HeaderMenus";

function splitBrandName(name: string): { lead: string; accent: string | null } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { lead: parts[0] ?? "Le Rêve", accent: null };
  return { lead: parts.slice(0, -1).join(" "), accent: parts[parts.length - 1] };
}

export function TopBar({ hass }: { hass: Hass }) {
  const { error } = hass;
  const { config } = useConfig();
  const appName = config?.branding.appName?.trim() || "Le Rêve";
  const { lead, accent } = splitBrandName(appName);

  // Di puncak halaman header transparan; setelah digulir menjadi kapsul kaca agar tetap terbaca.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Menu "Keluar" hanya berguna saat diakses lewat domain (jaringan lokal tidak memakai login).
  const [remote, setRemote] = useState(false);
  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ remote: boolean }>) : null))
      .then((s) => s && setRemote(s.remote))
      .catch(() => {});
  }, []);
  const logout = () =>
    fetch("/api/auth/logout", { method: "POST" })
      .catch(() => {})
      .finally(() => window.location.replace("/login"));

  return (
    <>
      {/* HP/tablet: kapsul melayang yang menempel di atas. Desktop: header biasa. */}
      <header
        data-scrolled={scrolled || undefined}
        className="app-bar sticky top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-2 lg:static lg:rounded-none lg:m-0 lg:mb-6 lg:px-1 lg:pb-2 lg:pt-1 fit:mb-0 fit:shrink-0 fit:pb-1 fit:pt-0 xl:flex-nowrap"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3 lg:mr-2 lg:flex-none">
          <BrandMark className="size-10 lg:hidden" />
          <div className="on-photo min-w-0">
            <p className="truncate font-display text-[1.7rem] font-bold italic leading-none tracking-[0.01em] text-ink lg:text-[2.15rem]">
              {lead}
              {accent && (
                <>
                  &nbsp;<span className="text-amber-700 dark:text-amber-500">{accent}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 lg:ml-auto lg:gap-3">
          <ThemeToggle />
          <NotificationMenu haError={error ?? null} />
          <ProfileMenu remote={remote} onLogout={logout} />
        </div>
      </header>
    </>
  );
}
