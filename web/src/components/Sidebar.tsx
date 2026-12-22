"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Settings, SlidersHorizontal, Video, Zap } from "lucide-react";
import { useConfig } from "@/hooks/ConfigProvider";
import { BrandMark } from "./BrandMark";

const ITEMS = [
  { href: "/", icon: House, label: "Beranda" },
  { href: "/perangkat", icon: SlidersHorizontal, label: "Perangkat" },
  { href: "/cctv", icon: Video, label: "CCTV" },
  { href: "/energi", icon: Zap, label: "Energi" },
  { href: "/pengaturan", icon: Settings, label: "Pengaturan" },
];

function NavList({ vertical }: { vertical: boolean }) {
  const pathname = usePathname();
  return (
    <ul className={`flex gap-2 ${vertical ? "flex-col" : "flex-row"}`}>
      {ITEMS.map(({ href, icon: Icon, label }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-label={label}
              title={label}
              aria-current={active ? "page" : undefined}
              className={`grid size-12 place-items-center rounded-full transition active:scale-95 lg:size-11 ${
                active
                  ? "bg-amber-500 text-white shadow-sm"
                  : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
              }`}
            >
              <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// Menu compact: pil kaca di tengah tinggi layar (desktop), dan pil melayang di tengah bawah (HP/tablet).
export function Sidebar() {
  const { config } = useConfig();
  const appName = config?.branding.appName?.trim() || "Le Rêve";

  return (
    <>
      <div className="sticky top-6 hidden h-[calc(100vh-3rem)] shrink-0 flex-col items-center lg:flex">
        {/* Logo di puncak kolom menu, sejajar dengan judul di header. */}
        <Link href="/" aria-label={`${appName}, ke Beranda`} className="rounded-full">
          <BrandMark />
        </Link>
        <nav aria-label="Navigasi utama" className="glass my-auto rounded-full p-1.5">
          <NavList vertical />
        </nav>
      </div>
      <nav
        aria-label="Navigasi utama"
        className="tab-bar fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2 rounded-full p-1.5 lg:hidden"
      >
        <NavList vertical={false} />
      </nav>
    </>
  );
}
